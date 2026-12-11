"""
Unit tests for CircuitBreaker and ResilientProviderRouter.
"""

from __future__ import annotations

import asyncio
from typing import List

import pytest

from app.core.exceptions import (
    ProviderError,
    ProviderRateLimitError,
    ProviderTimeoutError,
)
from app.providers.resilient_router import (
    CircuitBreaker,
    CircuitOpenError,
    CircuitState,
    ResilientProviderRouter,
)


class FakeClock:
    def __init__(self, initial: float = 100.0) -> None:
        self.now = initial

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


class StubProvider:
    def __init__(self, name: str, outcomes: List[object]) -> None:
        self.name = name
        self._outcomes = list(outcomes)
        self.calls = 0

    async def generate(self, prompt: str) -> str:
        self.calls += 1
        if not self._outcomes:
            return f"{self.name}:{prompt}"
        outcome = self._outcomes.pop(0)
        if isinstance(outcome, BaseException):
            raise outcome
        return f"{self.name}:{outcome}"


def test_circuit_breaker_transitions_closed_open_half_open_closed():
    clock = FakeClock()
    breaker = CircuitBreaker(
        name="gemini",
        failure_threshold=2,
        recovery_timeout_seconds=10.0,
        half_open_max_calls=1,
        clock=clock,
    )

    assert breaker.state == CircuitState.CLOSED
    assert breaker.allow_request() is True

    breaker.record_failure()
    assert breaker.state == CircuitState.CLOSED
    assert breaker.failure_count == 1

    breaker.record_failure()
    assert breaker.state == CircuitState.OPEN
    assert breaker.allow_request() is False
    assert breaker.retry_after_seconds() == pytest.approx(10.0)

    clock.advance(5.0)
    assert breaker.state == CircuitState.OPEN
    assert breaker.allow_request() is False
    assert breaker.retry_after_seconds() == pytest.approx(5.0)

    clock.advance(5.0)
    assert breaker.state == CircuitState.HALF_OPEN
    assert breaker.allow_request() is True
    # Only 1 probe allowed concurrently while HALF_OPEN
    assert breaker.allow_request() is False

    breaker.record_success()
    assert breaker.state == CircuitState.CLOSED
    assert breaker.failure_count == 0


def test_circuit_breaker_reopens_on_half_open_failure():
    clock = FakeClock()
    breaker = CircuitBreaker(
        name="openai",
        failure_threshold=1,
        recovery_timeout_seconds=5.0,
        clock=clock,
    )

    breaker.record_failure()
    assert breaker.state == CircuitState.OPEN

    clock.advance(5.0)
    assert breaker.state == CircuitState.HALF_OPEN
    assert breaker.allow_request() is True

    breaker.record_failure()
    assert breaker.state == CircuitState.OPEN
    assert breaker.allow_request() is False


@pytest.mark.asyncio
async def test_circuit_breaker_call_raises_circuit_open_error():
    clock = FakeClock()
    breaker = CircuitBreaker(
        name="deepgram",
        failure_threshold=1,
        recovery_timeout_seconds=15.0,
        clock=clock,
    )

    async def failing() -> str:
        raise ProviderTimeoutError("timeout", "deepgram", "STT")

    with pytest.raises(ProviderTimeoutError):
        await breaker.call(failing)

    assert breaker.state == CircuitState.OPEN
    with pytest.raises(CircuitOpenError) as exc_info:
        await breaker.call(failing)
    assert exc_info.value.provider_name == "deepgram"
    assert exc_info.value.retry_after_seconds == pytest.approx(15.0)


@pytest.mark.asyncio
async def test_router_retries_transient_error_on_primary_before_failing_over():
    primary = StubProvider(
        "gemini",
        [
            ProviderTimeoutError("transient timeout", "gemini", "LLM"),
            "primary-ok",
        ],
    )
    fallback = StubProvider("openai", ["fallback-ok"])

    router = ResilientProviderRouter(
        providers=[primary, fallback],
        failure_threshold=2,
        max_retries=1,
        retry_delay_seconds=0.0,
    )

    result = await router.call_method("generate", "hello")
    assert result == "gemini:primary-ok"
    assert primary.calls == 2
    assert fallback.calls == 0
    assert router.last_provider_name == "gemini"
    assert router.last_failover_used is False
    assert router.get_circuit_states()["gemini"] == CircuitState.CLOSED


@pytest.mark.asyncio
async def test_router_fails_over_to_fallback_and_opens_primary_circuit():
    clock = FakeClock()
    primary = StubProvider(
        "gemini",
        [
            ProviderRateLimitError("429", "gemini", "LLM"),
            ProviderRateLimitError("429", "gemini", "LLM"),
            ProviderRateLimitError("429", "gemini", "LLM"),
            ProviderRateLimitError("429", "gemini", "LLM"),
            "should-not-run-while-open",
        ],
    )
    fallback = StubProvider("openai", ["ok-1", "ok-2", "ok-3"])

    router = ResilientProviderRouter(
        providers=[primary, fallback],
        failure_threshold=2,
        recovery_timeout_seconds=20.0,
        max_retries=1,
        retry_delay_seconds=0.0,
        clock=clock,
    )

    res1 = await router.execute(lambda p: p.generate("turn-1"))
    assert res1 == "openai:ok-1"
    assert primary.calls == 2  # 1 initial + 1 retry
    assert router.last_provider_name == "openai"
    assert router.last_failover_used is True
    assert router.get_circuit_states()["gemini"] == CircuitState.CLOSED
    assert router.get_breaker("gemini").failure_count == 1

    res2 = await router.execute(lambda p: p.generate("turn-2"))
    assert res2 == "openai:ok-2"
    assert router.get_circuit_states()["gemini"] == CircuitState.OPEN

    # Third call must skip primary completely while OPEN
    primary_calls_before = primary.calls
    res3 = await router.execute(lambda p: p.generate("turn-3"))
    assert res3 == "openai:ok-3"
    assert primary.calls == primary_calls_before

    # After cooldown elapses, primary transitions to HALF_OPEN and recovers on success
    clock.advance(20.0)
    assert router.get_circuit_states()["gemini"] == CircuitState.HALF_OPEN
    res4 = await router.execute(lambda p: p.generate("turn-4"))
    assert res4 == "gemini:should-not-run-while-open"
    assert router.last_provider_name == "gemini"
    assert router.last_failover_used is False
    assert router.get_circuit_states()["gemini"] == CircuitState.CLOSED


@pytest.mark.asyncio
async def test_router_does_not_retry_non_retryable_error_and_falls_back():
    primary = StubProvider(
        "primary",
        [ProviderError("bad request", "primary", "LLM", is_retryable=False, status_code=400)],
    )
    fallback = StubProvider("fallback", ["recovered"])

    router = ResilientProviderRouter(
        providers=[primary, fallback],
        failure_threshold=3,
        max_retries=2,
        retry_delay_seconds=0.0,
    )

    result = await router.execute(lambda p: p.generate("test"))
    assert result == "fallback:recovered"
    assert primary.calls == 1  # Non-retryable should not retry on primary
    assert fallback.calls == 1
    assert router.last_provider_name == "fallback"
    assert router.last_failover_used is True


@pytest.mark.asyncio
async def test_router_raises_when_all_providers_fail_or_timeout():
    async def slow_call(_prompt: str) -> str:
        await asyncio.sleep(0.2)
        return "too-late"

    class SlowProvider:
        name = "slow"

        async def generate(self, prompt: str) -> str:
            return await slow_call(prompt)

    p1 = SlowProvider()
    p2 = StubProvider("backup", [ProviderError("down", "backup", "LLM", is_retryable=False)])

    router = ResilientProviderRouter(
        providers=[p1, p2],
        failure_threshold=2,
        max_retries=0,
        timeout_seconds=0.01,
    )

    with pytest.raises(ProviderError, match="down"):
        await router.call_method("generate", "hi")


@pytest.mark.asyncio
async def test_router_snapshots_reset_and_all_circuits_open():
    p1 = StubProvider("p1", [ProviderError("err1", "p1", "LLM", is_retryable=False)])
    p2 = StubProvider("p2", [ProviderError("err2", "p2", "LLM", is_retryable=False)])
    router = ResilientProviderRouter(
        providers=[p1, p2],
        failure_threshold=1,
        recovery_timeout_seconds=60.0,
        max_retries=0,
    )

    with pytest.raises(ProviderError, match="err2"):
        await router.call_method("generate", "q1")

    states = router.get_circuit_states()
    assert states == {"p1": CircuitState.OPEN, "p2": CircuitState.OPEN}
    snapshots = router.get_snapshots()
    assert [s["name"] for s in snapshots] == ["p1", "p2"]
    assert all(s["state"] == "OPEN" for s in snapshots)

    with pytest.raises(CircuitOpenError):
        await router.call_method("generate", "q2")

    router.reset_all()
    assert router.get_circuit_states() == {"p1": CircuitState.CLOSED, "p2": CircuitState.CLOSED}
