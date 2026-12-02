"""
Unit tests for STT, LLM, and TTS provider interfaces and factory wiring.
"""

import pytest
from app.config.settings import Settings, STTProviderType, LLMProviderType, TTSProviderType
from app.core.models import TargetLanguage
from app.providers.factory import ProviderFactory
from app.providers.stt.mock_provider import MockSTTProvider
from app.providers.llm.mock_provider import MockLLMProvider
from app.providers.tts.mock_provider import MockTTSProvider
from app.core.retry import async_retry_with_backoff
from app.core.exceptions import ProviderError, ProviderTimeoutError


@pytest.mark.asyncio
async def test_mock_stt_provider_transcription():
    """Verify MockSTTProvider initializes and transcribes audio."""
    provider = MockSTTProvider(default_response="Bonjour, je pratique le français.")
    await provider.initialize()
    assert provider.initialized is True

    result = await provider.transcribe(b"fake_pcm_data")
    assert result.text == "Bonjour, je pratique le français."
    assert result.confidence == 0.98
    assert len(result.words) > 0
    assert provider.transcribe_call_count == 1
    await provider.close()
    assert provider.initialized is False


@pytest.mark.asyncio
async def test_mock_llm_provider_generation_and_streaming():
    """Verify MockLLMProvider generates responses and stream chunks."""
    provider = MockLLMProvider()
    await provider.initialize()

    response = await provider.generate_response(messages=[{"role": "user", "content": "Hello"}])
    assert len(response) > 0
    assert provider.call_count == 1

    chunks = []
    async for chunk in provider.stream_response(messages=[{"role": "user", "content": "Test"}]):
        chunks.append(chunk)

    assert len(chunks) > 0
    await provider.close()


@pytest.mark.asyncio
async def test_mock_tts_provider_synthesizes_bytes():
    """Verify MockTTSProvider produces raw audio bytes."""
    provider = MockTTSProvider()
    await provider.initialize()

    audio_bytes = await provider.synthesize("Test phrase")
    assert isinstance(audio_bytes, bytes)
    assert len(audio_bytes) > 0
    await provider.close()


def test_provider_factory_mock_suite(mock_settings: Settings):
    """Verify that factory creates valid mock instances for all three components."""
    stt, llm, tts = ProviderFactory.create_provider_suite(mock_settings, TargetLanguage.GERMAN)
    assert isinstance(stt, MockSTTProvider)
    assert isinstance(llm, MockLLMProvider)
    assert isinstance(tts, MockTTSProvider)


@pytest.mark.asyncio
async def test_retry_decorator_recovers_from_transient_failure():
    """Verify that async_retry_with_backoff retries and succeeds on retryable failures."""
    attempts = 0

    @async_retry_with_backoff(max_retries=3, initial_delay=0.01)
    async def flaky_call():
        nonlocal attempts
        attempts += 1
        if attempts < 2:
            raise ProviderTimeoutError("Temporary network timeout", "test_p", "STT")
        return "success"

    result = await flaky_call()
    assert result == "success"
    assert attempts == 2

