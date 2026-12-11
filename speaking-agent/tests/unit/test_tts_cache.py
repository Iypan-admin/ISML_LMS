"""
Unit tests for TtsPhraseCache (LRU + optional Redis persistence) and
ConversationOrchestrator ResilientProviderRouter + TTS cache integration.
"""

from __future__ import annotations

import base64
import sys
import types
from typing import Any, Dict, List, Optional
from unittest.mock import MagicMock

import pytest

from app.conversation.orchestrator import ConversationOrchestrator
from app.conversation.state import ConversationSession
from app.core.exceptions import ProviderError, ProviderRateLimitError, ProviderTimeoutError
from app.core.models import ParticipantMetadata, ProficiencyLevel, TargetLanguage
from app.providers.llm.base import BaseLLMProvider
from app.providers.resilient_router import CircuitState
from app.providers.tts.base import BaseTTSProvider
from app.providers.tts.tts_cache import TtsPhraseCache


class FakeClock:
    def __init__(self, initial: float = 1000.0) -> None:
        self.now = initial

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


class InMemoryMockRedis:
    """Minimal in-memory Redis mock supporting get and setex."""

    def __init__(self) -> None:
        self.data: Dict[str, Any] = {}
        self.ttls: Dict[str, int] = {}

    def setex(self, key: str, ttl: int, value: str) -> bool:
        self.data[key] = value
        self.ttls[key] = ttl
        return True

    def get(self, key: str) -> Any:
        return self.data.get(key)


class StubLLMProvider(BaseLLMProvider):
    def __init__(self, name: str, outcomes: List[Any]) -> None:
        super().__init__(name=name, model="stub-llm")
        self._outcomes = list(outcomes)
        self.calls = 0

    async def initialize(self) -> None:
        pass

    async def generate_response(
        self,
        messages: List[Dict[str, str]],
        system_prompt: Optional[str] = None,
        temperature: float = 0.7,
        max_tokens: int = 250,
    ) -> str:
        self.calls += 1
        outcome = self._outcomes.pop(0) if self._outcomes else f"{self.name}-default"
        if isinstance(outcome, BaseException):
            raise outcome
        return str(outcome)

    async def stream_response(self, messages, system_prompt=None, temperature=0.7, max_tokens=250):
        yield await self.generate_response(messages, system_prompt, temperature, max_tokens)

    def get_livekit_llm(self) -> Any:
        return None

    async def close(self) -> None:
        pass


class StubTTSProvider(BaseTTSProvider):
    def __init__(
        self,
        name: str,
        outcomes: List[Any],
        voice: str = "alloy",
        language: TargetLanguage = TargetLanguage.ENGLISH,
    ) -> None:
        super().__init__(name=name, voice=voice, language=language)
        self._outcomes = list(outcomes)
        self.calls = 0

    async def initialize(self) -> None:
        pass

    async def synthesize(self, text: str, voice: Optional[str] = None) -> bytes:
        self.calls += 1
        outcome = self._outcomes.pop(0) if self._outcomes else f"{self.name}:{text}".encode("utf-8")
        if isinstance(outcome, BaseException):
            raise outcome
        return bytes(outcome)

    async def synthesize_stream(self, text: str, voice: Optional[str] = None):
        yield await self.synthesize(text, voice=voice)

    def get_livekit_tts(self) -> Any:
        return None

    async def close(self) -> None:
        pass


def _make_session(session_id: str = "sess_cache_1") -> ConversationSession:
    meta = ParticipantMetadata(
        student_id="student_1",
        tenant_id="tenant_1",
        session_id=session_id,
        language=TargetLanguage.ENGLISH,
        level=ProficiencyLevel.B1,
    )
    session = ConversationSession(session_id=session_id, metadata=meta)
    session.system_prompt = "You are a helpful speaking coach."
    session.start()
    return session


# ---------------------------------------------------------------------------
# TtsPhraseCache Unit Tests
# ---------------------------------------------------------------------------


def test_tts_cache_hit_miss_normalization_and_stats(monkeypatch):
    monkeypatch.delenv("REDIS_URL", raising=False)
    cache = TtsPhraseCache(max_entries=256, ttl_seconds=86400)

    key = ("openai", "alloy", TargetLanguage.ENGLISH, "Great job!")
    assert cache.get_audio(key) is None

    cache.put_audio(key, b"audio-bytes-1")

    # Whitespace, case, and string-vs-Enum language normalize to the same SHA-256 key
    normalized_key = ("OpenAI ", " ALLOY ", "en", "  great   job!  ")
    assert cache.build_key(key) == cache.build_key(normalized_key)
    assert cache.get_audio(normalized_key) == b"audio-bytes-1"

    # Different voice or text is a cache miss
    assert cache.get_audio(("openai", "nova", "en", "Great job!")) is None

    stats = cache.stats()
    assert stats["entries"] == 1
    assert stats["max_entries"] == 256
    assert stats["ttl_seconds"] == 86400.0
    assert stats["hits"] == 1
    assert stats["memory_hits"] == 1
    assert stats["redis_hits"] == 0
    assert stats["misses"] == 2
    assert stats["puts"] == 1
    assert stats["evictions"] == 0
    assert stats["redis_enabled"] is False


def test_tts_cache_lru_eviction_and_ttl_expiry(monkeypatch):
    monkeypatch.delenv("REDIS_URL", raising=False)
    clock = FakeClock(initial=500.0)
    cache = TtsPhraseCache(max_entries=2, ttl_seconds=60.0, clock=clock)

    k1 = ("mock", "v1", "en", "one")
    k2 = ("mock", "v1", "en", "two")
    k3 = ("mock", "v1", "en", "three")

    cache.put_audio(k1, b"a1")
    cache.put_audio(k2, b"a2")

    # Access k1 so k2 becomes least recently used
    assert cache.get_audio(k1) == b"a1"

    # Adding k3 must evict k2, keeping k1 and k3
    cache.put_audio(k3, b"a3")
    assert cache.get_audio(k2) is None
    assert cache.get_audio(k1) == b"a1"
    assert cache.get_audio(k3) == b"a3"
    assert cache.stats()["evictions"] == 1

    # Advance past TTL -> entries expire
    clock.advance(61.0)
    assert cache.get_audio(k1) is None
    assert cache.get_audio(k3) is None
    assert cache.stats()["entries"] == 0


def test_tts_cache_redis_base64_persistence_and_warm_memory(monkeypatch):
    mock_redis = InMemoryMockRedis()
    fake_redis_module = types.SimpleNamespace(
        Redis=types.SimpleNamespace(from_url=MagicMock(return_value=mock_redis))
    )
    monkeypatch.setitem(sys.modules, "redis", fake_redis_module)
    monkeypatch.setenv("REDIS_URL", "redis://localhost:6379/0")

    writer_cache = TtsPhraseCache(max_entries=16, ttl_seconds=3600)
    key = ("cartesia", "sonic", "fr", "Très bien !")
    audio = b"\x00\x01\xffPCM-DATA"
    writer_cache.put_audio(key, audio)

    digest = writer_cache.build_key(key)
    redis_key = f"speaking_agent:tts_cache:{digest}"
    assert redis_key in mock_redis.data
    assert mock_redis.ttls[redis_key] == 3600
    assert base64.b64decode(mock_redis.data[redis_key]) == audio

    # A cold cache instance with empty memory reads from Redis and warms its LRU
    reader_cache = TtsPhraseCache(max_entries=16, ttl_seconds=3600)
    assert reader_cache.get_audio(key) == audio
    assert reader_cache.stats()["redis_hits"] == 1
    assert reader_cache.stats()["memory_hits"] == 0

    # Second read hits in-memory LRU directly
    assert reader_cache.get_audio(key) == audio
    assert reader_cache.stats()["memory_hits"] == 1


def test_tts_cache_graceful_fallback_on_redis_import_or_runtime_error(monkeypatch):
    # 1. Missing redis package even when REDIS_URL is set -> graceful LRU-only fallback
    monkeypatch.setenv("REDIS_URL", "redis://localhost:6379/0")
    monkeypatch.setitem(sys.modules, "redis", None)

    cache_no_pkg = TtsPhraseCache(max_entries=8, ttl_seconds=120)
    key = ("edge_tts", "en-US-AriaNeural", "en", "Keep going!")
    cache_no_pkg.put_audio(key, b"edge-audio")
    assert cache_no_pkg.get_audio(key) == b"edge-audio"
    assert cache_no_pkg.stats()["redis_enabled"] is False

    # 2. Redis client raises on get/setex -> graceful LRU-only fallback
    failing_client = MagicMock()
    failing_client.setex.side_effect = ConnectionError("Redis down")
    failing_client.get.side_effect = TimeoutError("Redis timeout")

    cache_err = TtsPhraseCache(max_entries=8, ttl_seconds=120, client=failing_client)
    cache_err.put_audio(key, b"lru-fallback-audio")
    assert cache_err.get_audio(key) == b"lru-fallback-audio"
    assert cache_err.get_audio(("edge_tts", "en-US-AriaNeural", "en", "missing")) is None
    assert cache_err.stats()["redis_errors"] == 2


# ---------------------------------------------------------------------------
# ConversationOrchestrator Circuit Breaker + TTS Cache Integration Tests
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_orchestrator_backwards_compatible_init_and_zero_ms_tts_cache_hit(monkeypatch):
    monkeypatch.delenv("REDIS_URL", raising=False)
    llm = StubLLMProvider("primary-llm", ["Très bien !", "Très bien !"])
    tts = StubTTSProvider(
        "primary-tts",
        [b"synthesized-audio-1", b"should-not-be-called"],
        voice="alloy",
        language=TargetLanguage.FRENCH,
    )

    # Backwards-compatible 2-arg call without fallbacks or explicit cache
    orchestrator = ConversationOrchestrator(llm, tts)
    session = _make_session("sess_compat")

    text1, audio1 = await orchestrator.process_student_speech(session, "Bonjour !")
    assert text1 == "Très bien !"
    assert audio1 == b"synthesized-audio-1"
    assert tts.calls == 1

    # Second call with identical short phrase (<= 220 chars) hits TtsPhraseCache -> 0 TTS calls
    text2, audio2 = await orchestrator.process_student_speech(session, "Salut !")
    assert text2 == "Très bien !"
    assert audio2 == b"synthesized-audio-1"
    assert tts.calls == 1
    assert orchestrator.tts_cache.stats()["hits"] == 1


@pytest.mark.asyncio
async def test_orchestrator_skips_cache_for_long_phrases_over_220_chars(monkeypatch):
    monkeypatch.delenv("REDIS_URL", raising=False)
    long_text = "A" * 221
    tts = StubTTSProvider("primary-tts", [b"long-1", b"long-2"])
    llm = StubLLMProvider("primary-llm", [long_text, long_text])
    orchestrator = ConversationOrchestrator(llm_provider=llm, tts_provider=tts)

    audio1 = await orchestrator._synthesize_audio(long_text)
    audio2 = await orchestrator._synthesize_audio(long_text)

    assert audio1 == b"long-1"
    assert audio2 == b"long-2"
    assert tts.calls == 2
    assert orchestrator.tts_cache.stats()["entries"] == 0


@pytest.mark.asyncio
async def test_orchestrator_llm_circuit_breaker_and_fallback(monkeypatch):
    monkeypatch.delenv("REDIS_URL", raising=False)
    primary_llm = StubLLMProvider(
        "gemini",
        [
            ProviderError("gemini error 1", "gemini", "LLM", is_retryable=False),
            ProviderError("gemini error 2", "gemini", "LLM", is_retryable=False),
            ProviderError("gemini error 3", "gemini", "LLM", is_retryable=False),
            "should-be-skipped-while-open",
        ],
    )
    fallback_llm = StubLLMProvider("openai", ["fb-1", "fb-2", "fb-3", "fb-4"])
    tts = StubTTSProvider("mock-tts", [b"ok-audio"] * 4)

    orchestrator = ConversationOrchestrator(
        llm_provider=primary_llm,
        tts_provider=tts,
        llm_fallbacks=[fallback_llm],
    )
    session = _make_session("sess_llm_cb")

    # 3 non-retryable failures trip gemini's default threshold=3 circuit breaker
    for i in range(3):
        reply = await orchestrator._generate_ai_response(session)
        assert reply == f"fb-{i + 1}"
        assert orchestrator._llm_router.last_provider_name == "openai"
        assert orchestrator._llm_router.last_failover_used is True

    assert primary_llm.calls == 3
    assert orchestrator._llm_router.get_circuit_states()["gemini"] == CircuitState.OPEN

    # 4th call must skip primary_llm completely while circuit is OPEN
    reply4 = await orchestrator._generate_ai_response(session)
    assert reply4 == "fb-4"
    assert primary_llm.calls == 3
    assert fallback_llm.calls == 4


@pytest.mark.asyncio
async def test_orchestrator_tts_circuit_breaker_fallback_and_cache(monkeypatch):
    monkeypatch.delenv("REDIS_URL", raising=False)
    llm = StubLLMProvider("mock-llm", ["Good job!"])
    primary_tts = StubTTSProvider(
        "cartesia",
        [
            ProviderRateLimitError("429", "cartesia", "TTS"),
            ProviderRateLimitError("429", "cartesia", "TTS"),
            ProviderRateLimitError("429", "cartesia", "TTS"),
            ProviderRateLimitError("429", "cartesia", "TTS"),
            ProviderRateLimitError("429", "cartesia", "TTS"),
            ProviderRateLimitError("429", "cartesia", "TTS"),
        ],
    )
    # Speed up router retry sleep for deterministic fast unit test
    fallback_tts = StubTTSProvider("edge_tts", [b"edge-1", b"edge-2", b"edge-3"])
    cache = TtsPhraseCache(max_entries=16, ttl_seconds=60)

    orchestrator = ConversationOrchestrator(
        llm_provider=llm,
        tts_provider=primary_tts,
        tts_fallbacks=[fallback_tts],
        tts_cache=cache,
    )
    orchestrator._tts_router.retry_delay_seconds = 0.0

    # 3 failing phrases trip cartesia's circuit breaker to OPEN, failing over to edge_tts
    assert await orchestrator._synthesize_audio("Phrase 1") == b"edge-1"
    assert await orchestrator._synthesize_audio("Phrase 2") == b"edge-2"
    assert await orchestrator._synthesize_audio("Phrase 3") == b"edge-3"

    assert primary_tts.calls == 6  # 3 calls * (1 initial + 1 retry)
    assert orchestrator._tts_router.get_circuit_states()["cartesia"] == CircuitState.OPEN

    # Subsequent call for an already-cached phrase hits fallback's cached entry with 0 provider calls
    assert await orchestrator._synthesize_audio("Phrase 1") == b"edge-1"
    assert primary_tts.calls == 6
    assert fallback_tts.calls == 3
    assert cache.stats()["hits"] == 1
