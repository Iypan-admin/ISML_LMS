"""
Unit tests for Text-to-Speech (TTS) Providers, Multilingual Voice Registry,
Sentence Streaming Buffer, and Orchestrator Audio Streaming Pipeline.
"""

import pytest
import asyncio
from unittest.mock import AsyncMock, MagicMock, patch
from app.core.models import TargetLanguage, ProficiencyLevel, ParticipantMetadata
from app.core.exceptions import (
    TTSError,
    ConfigurationError,
    AuthorizationError,
    ProviderRateLimitError,
    ProviderTimeoutError,
)
from app.languages.voice_registry import (
    get_voice_for_language,
    EDGE_TTS_VOICE_MAP,
    ELEVENLABS_VOICE_MAP,
    CARTESIA_VOICE_MAP,
    OPENAI_VOICE_MAP,
)
from app.providers.tts.base import BaseTTSProvider
from app.providers.tts.edge_provider import EdgeTTSProvider
from app.providers.tts.elevenlabs_provider import ElevenLabsTTSProvider
from app.providers.tts.cartesia_provider import CartesiaTTSProvider
from app.providers.tts.mock_provider import MockTTSProvider
from app.providers.tts.stream_buffer import SentenceStreamBuffer, buffer_token_stream_to_sentences
from app.providers.factory import ProviderFactory
from app.config.settings import Settings, TTSProviderType, LLMProviderType, STTProviderType
from app.conversation.state import ConversationSession
from app.conversation.orchestrator import ConversationOrchestrator
from app.providers.llm.mock_provider import MockLLMProvider


# ---------------------------------------------------------------------------
# Multilingual Voice Registry Tests
# ---------------------------------------------------------------------------

def test_multilingual_voice_registry_five_languages():
    """Verify that all 5 target languages have explicit native voice mappings."""
    targets = [
        TargetLanguage.GERMAN,
        TargetLanguage.FRENCH,
        TargetLanguage.SPANISH,
        TargetLanguage.JAPANESE,
        TargetLanguage.ENGLISH,
    ]

    for lang in targets:
        assert lang in EDGE_TTS_VOICE_MAP
        assert lang in ELEVENLABS_VOICE_MAP
        assert lang in CARTESIA_VOICE_MAP
        assert lang in OPENAI_VOICE_MAP

        edge_voice = get_voice_for_language("edge_tts", lang)
        assert len(edge_voice) > 0
        assert edge_voice == EDGE_TTS_VOICE_MAP[lang]

        eleven_voice = get_voice_for_language("elevenlabs", lang)
        assert len(eleven_voice) > 0
        assert eleven_voice == ELEVENLABS_VOICE_MAP[lang]


def test_voice_override_precedence():
    """Verify that explicit override_voice takes precedence over default language mapping."""
    voice = get_voice_for_language("edge_tts", TargetLanguage.GERMAN, override_voice="custom-voice-xyz")
    assert voice == "custom-voice-xyz"


# ---------------------------------------------------------------------------
# SentenceStreamBuffer Tests
# ---------------------------------------------------------------------------

def test_sentence_stream_buffer_western_punctuation():
    """Verify SentenceStreamBuffer emits complete sentences on Western punctuation (. ! ?)."""
    buf = SentenceStreamBuffer()
    tokens = ["Hello", " Thomas", "!", " Welcome", " to", " the", " academy", ".", " Let's", " begin"]

    emitted = []
    for t in tokens:
        emitted.extend(buf.feed(t))

    assert len(emitted) == 2
    assert emitted[0] == "Hello Thomas!"
    assert emitted[1] == "Welcome to the academy."

    # Remaining in buffer
    remaining = buf.flush()
    assert len(remaining) == 1
    assert remaining[0] == "Let's begin"


def test_sentence_stream_buffer_japanese_punctuation():
    """Verify SentenceStreamBuffer emits complete sentences on Japanese punctuation (。 ！ ？)."""
    buf = SentenceStreamBuffer()
    tokens = ["はじめまして", "！", "わたしは", "AIコーチです", "。", "よろしくお願いします"]

    emitted = []
    for t in tokens:
        emitted.extend(buf.feed(t))

    assert len(emitted) == 2
    assert emitted[0] == "はじめまして！"
    assert emitted[1] == "わたしはAIコーチです。"

    remaining = buf.flush()
    assert len(remaining) == 1
    assert remaining[0] == "よろしくお願いします"


@pytest.mark.asyncio
async def test_buffer_token_stream_to_sentences_async_generator():
    """Verify async generator converts token stream into complete sentences."""
    async def sample_tokens():
        for tok in ["Guten ", "Tag! ", "Wie ", "geht ", "es ", "dir?"]:
            yield tok

    sentences = []
    async for sentence in buffer_token_stream_to_sentences(sample_tokens()):
        sentences.append(sentence)

    assert len(sentences) == 2
    assert sentences[0] == "Guten Tag!"
    assert sentences[1] == "Wie geht es dir?"


# ---------------------------------------------------------------------------
# Edge-TTS Provider Tests
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_edge_tts_initialization():
    """Verify EdgeTTSProvider initializes with correct language voice."""
    provider = EdgeTTSProvider(language=TargetLanguage.GERMAN)
    await provider.initialize()
    assert provider.name == "edge_tts"
    assert provider.voice == "de-DE-KillianNeural"
    assert provider.language == TargetLanguage.GERMAN
    assert provider.initialized is True
    await provider.close()


@pytest.mark.asyncio
async def test_edge_tts_synthesize_empty_text():
    """Verify synthesizing empty string returns empty bytes immediately."""
    provider = EdgeTTSProvider(language=TargetLanguage.ENGLISH)
    assert await provider.synthesize("") == b""
    assert await provider.synthesize("   ") == b""


@pytest.mark.asyncio
async def test_edge_tts_synthesize_mocked_stream():
    """Verify EdgeTTSProvider accumulates stream chunks into bytes."""
    provider = EdgeTTSProvider(language=TargetLanguage.FRENCH)

    mock_chunks = [
        {"type": "audio", "data": b"CHUNK1"},
        {"type": "WordBoundary", "data": "ignore"},
        {"type": "audio", "data": b"CHUNK2"},
    ]

    class MockComm:
        async def stream(self):
            for c in mock_chunks:
                yield c

    with patch("edge_tts.Communicate", return_value=MockComm()):
        audio = await provider.synthesize("Bonjour!")
        assert audio == b"CHUNK1CHUNK2"


@pytest.mark.asyncio
async def test_edge_tts_streaming_yields_audio_chunks():
    """Verify synthesize_stream yields audio chunks iteratively."""
    provider = EdgeTTSProvider(language=TargetLanguage.SPANISH)

    mock_chunks = [
        {"type": "audio", "data": b"SPANISH_AUDIO_1"},
        {"type": "audio", "data": b"SPANISH_AUDIO_2"},
    ]

    class MockComm:
        async def stream(self):
            for c in mock_chunks:
                yield c

    with patch("edge_tts.Communicate", return_value=MockComm()):
        received = []
        async for chunk in provider.synthesize_stream("¡Hola!"):
            received.append(chunk)

        assert len(received) == 2
        assert received == [b"SPANISH_AUDIO_1", b"SPANISH_AUDIO_2"]


# ---------------------------------------------------------------------------
# ElevenLabs Provider Tests
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_elevenlabs_missing_api_key_raises_configuration_error():
    """Verify ElevenLabsTTSProvider raises ConfigurationError if api_key is missing."""
    provider = ElevenLabsTTSProvider(api_key=None)
    with pytest.raises(ConfigurationError):
        await provider.initialize()


@pytest.mark.asyncio
async def test_elevenlabs_auth_error_401():
    """Verify HTTP 401 from ElevenLabs is mapped to AuthorizationError."""
    provider = ElevenLabsTTSProvider(api_key="bad_eleven_key")
    provider._client = AsyncMock()

    mock_resp = MagicMock()
    mock_resp.status_code = 401
    mock_resp.text = "Invalid API Key"
    provider._client.post = AsyncMock(return_value=mock_resp)

    with pytest.raises(AuthorizationError) as exc_info:
        await provider.synthesize("Hello")
    assert "authentication failed" in str(exc_info.value)


@pytest.mark.asyncio
async def test_elevenlabs_quota_exhausted_402():
    """Verify HTTP 402 quota error is mapped to non-retryable TTSError."""
    provider = ElevenLabsTTSProvider(api_key="valid_key")
    provider._client = AsyncMock()

    mock_resp = MagicMock()
    mock_resp.status_code = 402
    mock_resp.text = "Quota exceeded"
    provider._client.post = AsyncMock(return_value=mock_resp)

    with pytest.raises(TTSError) as exc_info:
        await provider.synthesize("Hello")
    assert exc_info.value.is_retryable is False
    assert exc_info.value.status_code == 402
    assert "quota exhausted" in str(exc_info.value).lower()


@pytest.mark.asyncio
async def test_elevenlabs_rate_limit_429():
    """Verify HTTP 429 is mapped to ProviderRateLimitError."""
    provider = ElevenLabsTTSProvider(api_key="valid_key")
    provider._client = AsyncMock()

    mock_resp = MagicMock()
    mock_resp.status_code = 429
    mock_resp.text = "Too many requests"
    provider._client.post = AsyncMock(return_value=mock_resp)

    with pytest.raises(ProviderRateLimitError) as exc_info:
        await provider.synthesize("Hello")
    assert "rate limit exceeded" in str(exc_info.value).lower()


@pytest.mark.asyncio
async def test_elevenlabs_server_error_500():
    """Verify HTTP 500 is mapped to retryable TTSError."""
    provider = ElevenLabsTTSProvider(api_key="valid_key")
    provider._client = AsyncMock()

    mock_resp = MagicMock()
    mock_resp.status_code = 500
    mock_resp.text = "Internal Server Error"
    provider._client.post = AsyncMock(return_value=mock_resp)

    with pytest.raises(TTSError) as exc_info:
        await provider.synthesize("Hello")
    assert exc_info.value.is_retryable is True


@pytest.mark.asyncio
async def test_elevenlabs_successful_synthesis():
    """Verify successful synthesis returns response audio content."""
    provider = ElevenLabsTTSProvider(api_key="valid_key")
    provider._client = AsyncMock()

    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.content = b"MP3_SYNTHESIZED_AUDIO_BYTES"
    provider._client.post = AsyncMock(return_value=mock_resp)

    audio = await provider.synthesize("Guten Tag")
    assert audio == b"MP3_SYNTHESIZED_AUDIO_BYTES"


# ---------------------------------------------------------------------------
# Cartesia Provider Tests
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_cartesia_missing_api_key_raises_configuration_error():
    """Verify CartesiaTTSProvider raises ConfigurationError if api_key is missing."""
    provider = CartesiaTTSProvider(api_key=None)
    with pytest.raises(ConfigurationError):
        await provider.initialize()


@pytest.mark.asyncio
async def test_cartesia_auth_error_401():
    """Verify HTTP 401 from Cartesia is mapped to AuthorizationError."""
    provider = CartesiaTTSProvider(api_key="bad_cartesia_key")
    provider._client = AsyncMock()

    mock_resp = MagicMock()
    mock_resp.status_code = 401
    mock_resp.text = "Unauthorized"
    provider._client.post = AsyncMock(return_value=mock_resp)

    with pytest.raises(AuthorizationError):
        await provider.synthesize("Hello")


# ---------------------------------------------------------------------------
# Provider Factory Tests
# ---------------------------------------------------------------------------

def test_provider_factory_creates_edge_tts():
    """Verify ProviderFactory creates EdgeTTSProvider with correct language voice."""
    settings = Settings(
        TTS_PROVIDER=TTSProviderType.EDGE_TTS,
        TTS_TIMEOUT_SECONDS=12.0,
    )
    provider = ProviderFactory.create_tts_provider(settings, language=TargetLanguage.JAPANESE)
    assert isinstance(provider, EdgeTTSProvider)
    assert provider.name == "edge_tts"
    assert provider.language == TargetLanguage.JAPANESE
    assert provider.voice == "ja-JP-NanamiNeural"


def test_provider_factory_creates_elevenlabs():
    """Verify ProviderFactory creates ElevenLabsTTSProvider."""
    settings = Settings(
        TTS_PROVIDER=TTSProviderType.ELEVENLABS,
        ELEVENLABS_API_KEY="test_eleven_key",
    )
    provider = ProviderFactory.create_tts_provider(settings, language=TargetLanguage.GERMAN)
    assert isinstance(provider, ElevenLabsTTSProvider)
    assert provider.name == "elevenlabs"
    assert provider.language == TargetLanguage.GERMAN
    assert provider.api_key == "test_eleven_key"


def test_provider_factory_creates_cartesia():
    """Verify ProviderFactory creates CartesiaTTSProvider."""
    settings = Settings(
        TTS_PROVIDER=TTSProviderType.CARTESIA,
        CARTESIA_API_KEY="test_cartesia_key",
    )
    provider = ProviderFactory.create_tts_provider(settings, language=TargetLanguage.FRENCH)
    assert isinstance(provider, CartesiaTTSProvider)
    assert provider.name == "cartesia"
    assert provider.language == TargetLanguage.FRENCH
    assert provider.api_key == "test_cartesia_key"


# ---------------------------------------------------------------------------
# Orchestrator End-to-End Audio Streaming Test
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_orchestrator_stream_student_speech_audio():
    """
    Verifies the complete real-time streaming pipeline:
    LLM Token Stream -> Sentence Boundary Buffer -> Incremental TTS Audio Chunks.
    """
    llm_mock = MockLLMProvider()
    tts_mock = MockTTSProvider()
    orchestrator = ConversationOrchestrator(llm_provider=llm_mock, tts_provider=tts_mock)

    meta = ParticipantMetadata(
        student_id="std_audio_stream",
        tenant_id="tenant_stream",
        session_id="sess_audio_stream",
        language=TargetLanguage.GERMAN,
        level=ProficiencyLevel.B1,
    )
    session = ConversationSession(session_id="sess_audio_stream", metadata=meta)
    session.system_prompt = "Du bist ein Deutschlehrer."
    session.start()

    audio_chunks = []
    async for chunk in orchestrator.stream_student_speech_audio(
        session=session,
        speech_text="Ich möchte Deutsch sprechen lernen.",
    ):
        audio_chunks.append(chunk)

    assert len(audio_chunks) > 0
    total_audio_bytes = sum(len(c) for c in audio_chunks)
    assert total_audio_bytes > 0
    # Both turns must be logged in session history
    assert len(session.turns) == 2
    assert session.turns[0].speaker == "student"
    assert session.turns[1].speaker == "agent"
    assert len(session.turns[1].transcription) > 0
