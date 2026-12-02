"""
Dedicated unit and contract tests for Speech-to-Text (STT) providers.
Tests Deepgram, Whisper, and Mock STT across all 5 target languages,
error conditions (auth, rate-limit, 5xx, timeout), and structured TranscriptionResult models.
"""

import pytest
import httpx
from unittest.mock import AsyncMock, patch, MagicMock

from app.core.models import TargetLanguage, TranscriptionResult
from app.core.exceptions import (
    STTError,
    ConfigurationError,
    AuthorizationError,
    ValidationError,
    ProviderTimeoutError,
    ProviderRateLimitError,
)
from app.providers.stt.deepgram_provider import DeepgramSTTProvider, DEEPGRAM_LANG_MAP
from app.providers.stt.whisper_provider import WhisperSTTProvider, WHISPER_LANG_MAP
from app.providers.stt.mock_provider import MockSTTProvider


# ==============================================================================
# 1. DEEPGRAM STT PROVIDER TESTS
# ==============================================================================

def test_deepgram_language_mappings():
    """Verify Deepgram language codes conform to BCP-47 for all 5 languages."""
    assert DEEPGRAM_LANG_MAP[TargetLanguage.GERMAN] == "de"
    assert DEEPGRAM_LANG_MAP[TargetLanguage.FRENCH] == "fr"
    assert DEEPGRAM_LANG_MAP[TargetLanguage.SPANISH] == "es"
    assert DEEPGRAM_LANG_MAP[TargetLanguage.JAPANESE] == "ja"
    assert DEEPGRAM_LANG_MAP[TargetLanguage.ENGLISH] == "en-US"


@pytest.mark.asyncio
async def test_deepgram_missing_key_raises_configuration_error():
    """Verify that instantiating or initializing without API key fails fast."""
    provider = DeepgramSTTProvider(api_key="")
    with pytest.raises(ConfigurationError) as exc_info:
        await provider.initialize()
    assert "Deepgram API Key is required" in str(exc_info.value)


@pytest.mark.asyncio
async def test_deepgram_empty_audio_returns_empty_result():
    """Verify that empty audio returns is_empty=True without calling external API."""
    provider = DeepgramSTTProvider(api_key="test_key", language=TargetLanguage.GERMAN)
    # Mock http client so no real network call happens
    provider._http_client = AsyncMock()

    result = await provider.transcribe(b"")
    assert result.is_empty is True
    assert result.text == ""
    assert result.confidence == 0.0
    assert result.language == TargetLanguage.GERMAN
    # HTTP client should not have been called
    provider._http_client.post.assert_not_called()


@pytest.mark.asyncio
async def test_deepgram_payload_too_small_raises_validation_error():
    """Verify that tiny corrupted audio payload (< 64 bytes) raises ValidationError."""
    provider = DeepgramSTTProvider(api_key="test_key")
    provider._http_client = AsyncMock()

    with pytest.raises(ValidationError) as exc_info:
        await provider.transcribe(b"too_short")
    assert "Audio payload too small" in str(exc_info.value)


@pytest.mark.asyncio
async def test_deepgram_successful_transcription_parsing():
    """Verify parsing of valid Deepgram JSON with word timings and duration."""
    provider = DeepgramSTTProvider(api_key="dg_test_key", language=TargetLanguage.GERMAN)
    mock_client = AsyncMock()

    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {
        "results": {
            "channels": [
                {
                    "alternatives": [
                        {
                            "transcript": "Guten Morgen, wie geht es Ihnen heute?",
                            "confidence": 0.985,
                            "words": [
                                {"word": "guten", "start": 0.1, "end": 0.4, "confidence": 0.99},
                                {"word": "morgen", "start": 0.45, "end": 0.8, "confidence": 0.98},
                                {"word": "wie", "start": 0.85, "end": 1.0, "confidence": 0.99},
                                {"word": "geht", "start": 1.05, "end": 1.3, "confidence": 0.98},
                                {"word": "es", "start": 1.35, "end": 1.5, "confidence": 0.99},
                                {"word": "ihnen", "start": 1.55, "end": 1.8, "confidence": 0.97},
                                {"word": "heute", "start": 1.85, "end": 2.2, "confidence": 0.98},
                            ],
                        }
                    ]
                }
            ]
        },
        "metadata": {
            "duration": 2.25,
            "model": "nova-2-general",
        },
    }
    mock_client.post.return_value = mock_resp
    provider._http_client = mock_client

    dummy_audio = b"RIFF" + b"\x00" * 2000
    result = await provider.transcribe(dummy_audio, language=TargetLanguage.GERMAN)

    assert result.text == "Guten Morgen, wie geht es Ihnen heute?"
    assert result.language == TargetLanguage.GERMAN
    assert result.confidence == 0.98
    assert result.duration_seconds == 2.25
    assert len(result.words) == 7
    assert result.words[0].word == "guten"
    assert result.words[0].start == 0.1
    assert result.words[0].end == 0.4
    assert result.is_empty is False


@pytest.mark.asyncio
async def test_deepgram_auth_failure_raises_authorization_error():
    """Verify HTTP 401 raises AuthorizationError."""
    provider = DeepgramSTTProvider(api_key="invalid_key")
    mock_client = AsyncMock()
    mock_resp = MagicMock()
    mock_resp.status_code = 401
    mock_client.post.return_value = mock_resp
    provider._http_client = mock_client

    with pytest.raises(AuthorizationError):
        await provider.transcribe(b"RIFF" + b"\x00" * 500)


@pytest.mark.asyncio
async def test_deepgram_rate_limit_raises_rate_limit_error():
    """Verify HTTP 429 raises ProviderRateLimitError with Retry-After header."""
    provider = DeepgramSTTProvider(api_key="valid_key")
    mock_client = AsyncMock()
    mock_resp = MagicMock()
    mock_resp.status_code = 429
    mock_resp.headers = {"Retry-After": "4.5"}
    mock_client.post.return_value = mock_resp
    provider._http_client = mock_client

    with pytest.raises(ProviderRateLimitError) as exc_info:
        await provider.transcribe(b"RIFF" + b"\x00" * 500)
    assert exc_info.value.retry_after_seconds == 4.5
    assert exc_info.value.is_retryable is True


@pytest.mark.asyncio
async def test_deepgram_timeout_raises_provider_timeout_error():
    """Verify that network timeout raises ProviderTimeoutError."""
    provider = DeepgramSTTProvider(api_key="valid_key")
    mock_client = AsyncMock()
    mock_client.post.side_effect = httpx.ReadTimeout("Read timed out")
    provider._http_client = mock_client

    with pytest.raises(ProviderTimeoutError):
        await provider.transcribe(b"RIFF" + b"\x00" * 500)


# ==============================================================================
# 2. OPENAI WHISPER STT PROVIDER TESTS
# ==============================================================================

def test_whisper_language_mappings():
    """Verify Whisper ISO-639-1 language codes for all 5 languages."""
    assert WHISPER_LANG_MAP[TargetLanguage.GERMAN] == "de"
    assert WHISPER_LANG_MAP[TargetLanguage.FRENCH] == "fr"
    assert WHISPER_LANG_MAP[TargetLanguage.SPANISH] == "es"
    assert WHISPER_LANG_MAP[TargetLanguage.JAPANESE] == "ja"
    assert WHISPER_LANG_MAP[TargetLanguage.ENGLISH] == "en"


@pytest.mark.asyncio
async def test_whisper_successful_transcription_japanese():
    """Verify Whisper parses Japanese speech with kanji and kana properly."""
    provider = WhisperSTTProvider(api_key="sk-test", language=TargetLanguage.JAPANESE)
    mock_client = AsyncMock()

    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {
        "text": "初めまして、よろしくお願いします。",
        "duration": 2.8,
        "words": [
            {"word": "初めまして", "start": 0.2, "end": 1.2},
            {"word": "よろしく", "start": 1.3, "end": 1.9},
            {"word": "お願い", "start": 2.0, "end": 2.3},
            {"word": "します", "start": 2.4, "end": 2.7},
        ],
    }
    mock_client.post.return_value = mock_resp
    provider._http_client = mock_client

    result = await provider.transcribe(b"RIFF" + b"\x00" * 1000, language=TargetLanguage.JAPANESE)
    assert result.text == "初めまして、よろしくお願いします。"
    assert result.language == TargetLanguage.JAPANESE
    assert len(result.words) == 4
    assert result.duration_seconds == 2.8


# ==============================================================================
# 3. MOCK STT MULTILINGUAL RESPONSES
# ==============================================================================

@pytest.mark.asyncio
@pytest.mark.parametrize("lang,expected_substring", [
    (TargetLanguage.GERMAN, "Guten Tag"),
    (TargetLanguage.FRENCH, "Bonjour"),
    (TargetLanguage.SPANISH, "Hola"),
    (TargetLanguage.JAPANESE, "こんにちは"),
    (TargetLanguage.ENGLISH, "Hello"),
])
async def test_mock_stt_language_defaults(lang: TargetLanguage, expected_substring: str):
    """Verify MockSTTProvider returns appropriate default sentences when target language is supplied."""
    provider = MockSTTProvider(language=lang)
    result = await provider.transcribe(b"RIFF" + b"\x00" * 500, language=lang)
    assert expected_substring in result.text
    assert result.language == lang
    assert result.is_empty is False

