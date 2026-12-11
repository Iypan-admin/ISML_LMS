"""
Circuit breaker and resilient multi-provider fallback router for Speaking Agent.
Provides CLOSED -> OPEN -> HALF_OPEN circuit state transitions, async retry with
exponential backoff, and ordered failover across [primary, fallback, ...] providers.
"""

from __future__ import annotations

import asyncio
import logging
import time
from enum import Enum
from typing import Any, Awaitable, Callable, Dict, List, Optional, Sequence, Tuple, TypeVar

from app.core.exceptions import (
    ProviderError,
    ProviderRateLimitError,
    ProviderTimeoutError,
)

logger = logging.getLogger("speaking-agent.resilient-router")

T = TypeVar("T")


class CircuitState(str, Enum):
    CLOSED = "CLOSED"
    OPEN = "OPEN"
    HALF_OPEN = "HALF_OPEN"


class CircuitOpenError(ProviderError):
    """Raised when a provider circuit breaker is OPEN and rejects calls."""

    def __init__(self, provider_name: str, retry_after_seconds: float = 0.0):
        super().__init__(
            message=(
                f"Circuit breaker is OPEN for provider '{provider_name}' "
                f"(retry after {retry_after_seconds:.2f}s)"
            ),
            provider_name=provider_name,
            provider_type="ROUTER",
            is_retryable=False,
            status_code=503,
            details={"retry_after_seconds": retry_after_seconds},
        )
        self.retry_after_seconds = retry_after_seconds


def is_retryable_exception(exc: Exception) -> bool:
    """Determines whether an exception is transient and eligible for async retry."""
    if isinstance(exc, CircuitOpenError):
        return False
    if isinstance(exc, (ProviderTimeoutError, ProviderRateLimitError, asyncio.TimeoutError, TimeoutError)):
        return True
    if isinstance(exc, (ConnectionError, ConnectionResetError, ConnectionAbortedError)):
        return True
    if isinstance(exc, ProviderError):
        return bool(exc.is_retryable)
    return False


class CircuitBreaker:
    """
    Async-compatible circuit breaker implementing CLOSED -> OPEN -> HALF_OPEN -> CLOSED.
    """

    def __init__(
        self,
        name: str = "default",
        failure_threshold: int = 3,
        recovery_timeout_seconds: float = 30.0,
        half_open_max_calls: int = 1,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        if failure_threshold < 1:
            raise ValueError("failure_threshold must be >= 1")
        if recovery_timeout_seconds < 0:
            raise ValueError("recovery_timeout_seconds must be >= 0")
        if half_open_max_calls < 1:
            raise ValueError("half_open_max_calls must be >= 1")

        self.name = name
        self.failure_threshold = failure_threshold
        self.recovery_timeout_seconds = recovery_timeout_seconds
        self.half_open_max_calls = half_open_max_calls
        self._clock = clock

        self._state: CircuitState = CircuitState.CLOSED
        self._failure_count: int = 0
        self._opened_at: Optional[float] = None
        self._half_open_in_flight: int = 0

    def _refresh_state(self) -> None:
        if self._state == CircuitState.OPEN and self._opened_at is not None:
            elapsed = self._clock() - self._opened_at
            if elapsed >= self.recovery_timeout_seconds:
                self._state = CircuitState.HALF_OPEN
                self._half_open_in_flight = 0
                logger.info(
                    "Circuit '%s' transitioned OPEN -> HALF_OPEN after %.2fs",
                    self.name,
                    elapsed,
                )

    @property
    def state(self) -> CircuitState:
        self._refresh_state()
        return self._state

    @property
    def failure_count(self) -> int:
        return self._failure_count

    def retry_after_seconds(self) -> float:
        if self._state != CircuitState.OPEN or self._opened_at is None:
            return 0.0
        remaining = self.recovery_timeout_seconds - (self._clock() - self._opened_at)
        return max(0.0, remaining)

    def allow_request(self) -> bool:
        self._refresh_state()
        if self._state == CircuitState.CLOSED:
            return True
        if self._state == CircuitState.OPEN:
            return False
        if self._half_open_in_flight < self.half_open_max_calls:
            self._half_open_in_flight += 1
            return True
        return False

    def release_half_open(self) -> None:
        if self._state == CircuitState.HALF_OPEN and self._half_open_in_flight > 0:
            self._half_open_in_flight -= 1

    def _trip(self) -> None:
        self._state = CircuitState.OPEN
        self._opened_at = self._clock()
        self._half_open_in_flight = 0
        logger.warning(
            "Circuit '%s' tripped to OPEN (failures=%d/%d)",
            self.name,
            self._failure_count,
            self.failure_threshold,
        )

    def record_success(self) -> None:
        prev_state = self._state
        self._state = CircuitState.CLOSED
        self._failure_count = 0
        self._opened_at = None
        self._half_open_in_flight = 0
        if prev_state != CircuitState.CLOSED:
            logger.info("Circuit '%s' recovered (%s -> CLOSED)", self.name, prev_state.value)

    def record_failure(self) -> None:
        if self._state == CircuitState.HALF_OPEN:
            self._failure_count = self.failure_threshold
            self._trip()
            return

        self._failure_count += 1
        if self._failure_count >= self.failure_threshold:
            self._trip()

    def reset(self) -> None:
        self._state = CircuitState.CLOSED
        self._failure_count = 0
        self._opened_at = None
        self._half_open_in_flight = 0

    async def call(
        self,
        func: Callable[..., Awaitable[T]],
        *args: Any,
        **kwargs: Any,
    ) -> T:
        if not self.allow_request():
            raise CircuitOpenError(self.name, self.retry_after_seconds())

        try:
            result = await func(*args, **kwargs)
        except asyncio.CancelledError:
            self.release_half_open()
            raise
        except Exception:
            self.record_failure()
            raise

        self.record_success()
        return result

    def snapshot(self) -> Dict[str, Any]:
        return {
            "name": self.name,
            "state": self.state.value,
            "failure_count": self._failure_count,
            "failure_threshold": self.failure_threshold,
            "retry_after_seconds": self.retry_after_seconds(),
        }


def _normalize_provider(entry: Any, index: int) -> Tuple[str, Any]:
    if isinstance(entry, tuple) and len(entry) == 2 and isinstance(entry[0], str):
        return entry[0], entry[1]
    name = getattr(entry, "name", None)
    if isinstance(name, str) and name.strip():
        return name.strip(), entry
    return f"provider-{index}", entry


class ResilientProviderRouter:
    """
    Routes async provider calls across an ordered provider chain ([primary, fallback, ...])
    with per-provider CircuitBreaker protection and exponential-backoff retries.
    """

    def __init__(
        self,
        providers: Sequence[Any],
        failure_threshold: int = 3,
        recovery_timeout_seconds: float = 30.0,
        half_open_max_calls: int = 1,
        max_retries: int = 1,
        retry_delay_seconds: float = 0.05,
        max_retry_delay_seconds: float = 1.0,
        backoff_factor: float = 2.0,
        timeout_seconds: Optional[float] = None,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        if not providers:
            raise ValueError("ResilientProviderRouter requires at least one provider")
        if max_retries < 0:
            raise ValueError("max_retries must be >= 0")

        self._providers: List[Tuple[str, Any]] = []
        self._breakers: Dict[str, CircuitBreaker] = {}
        seen_names: Dict[str, int] = {}

        for idx, entry in enumerate(providers):
            raw_name, provider = _normalize_provider(entry, idx)
            if raw_name in seen_names:
                seen_names[raw_name] += 1
                name = f"{raw_name}-{seen_names[raw_name]}"
            else:
                seen_names[raw_name] = 0
                name = raw_name

            self._providers.append((name, provider))
            self._breakers[name] = CircuitBreaker(
                name=name,
                failure_threshold=failure_threshold,
                recovery_timeout_seconds=recovery_timeout_seconds,
                half_open_max_calls=half_open_max_calls,
                clock=clock,
            )

        self.max_retries = max_retries
        self.retry_delay_seconds = retry_delay_seconds
        self.max_retry_delay_seconds = max_retry_delay_seconds
        self.backoff_factor = backoff_factor
        self.timeout_seconds = timeout_seconds

        self.last_provider_name: Optional[str] = None
        self.last_failover_used: bool = False

    @property
    def providers(self) -> List[Tuple[str, Any]]:
        return list(self._providers)

    def get_breaker(self, name: str) -> CircuitBreaker:
        return self._breakers[name]

    def get_circuit_states(self) -> Dict[str, CircuitState]:
        return {name: breaker.state for name, breaker in self._breakers.items()}

    def get_snapshots(self) -> List[Dict[str, Any]]:
        return [breaker.snapshot() for breaker in self._breakers.values()]

    def reset_all(self) -> None:
        for breaker in self._breakers.values():
            breaker.reset()

    async def execute(
        self,
        operation: Callable[[Any], Awaitable[T]],
        *,
        is_retryable: Optional[Callable[[Exception], bool]] = None,
    ) -> T:
        retry_predicate = is_retryable or is_retryable_exception
        last_error: Optional[Exception] = None
        failover_occurred = False

        for idx, (name, provider) in enumerate(self._providers):
            breaker = self._breakers[name]
            if not breaker.allow_request():
                logger.warning(
                    "Skipping provider '%s' because circuit breaker is OPEN",
                    name,
                )
                last_error = CircuitOpenError(name, breaker.retry_after_seconds())
                failover_occurred = True
                continue

            if idx > 0:
                failover_occurred = True

            delay = self.retry_delay_seconds
            for attempt in range(self.max_retries + 1):
                try:
                    coro = operation(provider)
                    if self.timeout_seconds is not None:
                        result = await asyncio.wait_for(coro, timeout=self.timeout_seconds)
                    else:
                        result = await coro
                    breaker.record_success()
                    self.last_provider_name = name
                    self.last_failover_used = failover_occurred
                    return result
                except asyncio.CancelledError:
                    breaker.release_half_open()
                    raise
                except Exception as exc:
                    if isinstance(exc, asyncio.TimeoutError):
                        wrapped: Exception = ProviderTimeoutError(
                            f"Provider '{name}' timed out after {self.timeout_seconds}s",
                            provider_name=name,
                            provider_type="ROUTER",
                        )
                    else:
                        wrapped = exc

                    last_error = wrapped
                    should_retry = retry_predicate(wrapped) and attempt < self.max_retries
                    if should_retry:
                        logger.warning(
                            "Transient failure on provider '%s' (attempt %d/%d): %s",
                            name,
                            attempt + 1,
                            self.max_retries + 1,
                            wrapped,
                        )
                        if delay > 0:
                            await asyncio.sleep(delay)
                            delay = min(delay * self.backoff_factor, self.max_retry_delay_seconds)
                        continue

                    breaker.record_failure()
                    logger.warning(
                        "Provider '%s' exhausted retries or failed non-retryably: %s",
                        name,
                        wrapped,
                    )
                    break

        assert last_error is not None
        raise last_error

    async def call_method(self, method_name: str, *args: Any, **kwargs: Any) -> Any:
        return await self.execute(
            lambda provider: getattr(provider, method_name)(*args, **kwargs)
        )
