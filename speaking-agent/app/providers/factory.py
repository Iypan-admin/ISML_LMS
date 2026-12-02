"""
Provider Factory for assembling STT, LLM, and TTS providers based on Settings and Session context.
"""

from typing import Tuple, Any, Optional
from app.config.settings import Settings, STTProviderType, LLMProviderType, TTSProviderType
from app.core.models import TargetLanguage
from app.providers.stt.base import BaseSTTProvider
from app.providers.stt.mock_provider import MockSTTProvider
from app.providers.stt.deepgram_provider import DeepgramSTTProvider
from app.providers.stt.whisper_provider import WhisperSTTProvider
from app.providers.llm.base import BaseLLMProvider
from app.providers.llm.mock_provider import MockLLMProvider
from app.providers.llm.openai_provider import OpenAILLMProvider
from app.providers.llm.gemini_provider import GeminiLLMProvider
from app.providers.tts.base import BaseTTSProvider
from app.providers.tts.mock_provider import MockTTSProvider
from app.providers.tts.openai_provider import OpenAITTSProvider
from app.providers.tts.edge_provider import EdgeTTSProvider
from app.providers.tts.elevenlabs_provider import ElevenLabsTTSProvider
from app.providers.tts.cartesia_provider import CartesiaTTSProvider


class ProviderFactory:
    """Creates provider instances according to configuration and requested target language."""

    @staticmethod
    def create_stt_provider(settings: Settings, language: TargetLanguage) -> BaseSTTProvider:
        if settings.STT_PROVIDER == STTProviderType.DEEPGRAM:
            key = settings.DEEPGRAM_API_KEY.get_secret_value() if settings.DEEPGRAM_API_KEY else None
            return DeepgramSTTProvider(api_key=key, language=language)
        elif settings.STT_PROVIDER == STTProviderType.OPENAI:
            key = settings.OPENAI_API_KEY.get_secret_value() if settings.OPENAI_API_KEY else None
            return WhisperSTTProvider(api_key=key, language=language)
        return MockSTTProvider(name="mock-stt", language=language)

    @staticmethod
    def create_llm_provider(settings: Settings) -> BaseLLMProvider:
        if settings.LLM_PROVIDER == LLMProviderType.GEMINI:
            key = settings.GEMINI_API_KEY.get_secret_value() if settings.GEMINI_API_KEY else None
            return GeminiLLMProvider(
                api_key=key,
                model=settings.GEMINI_MODEL,
                timeout_seconds=settings.PROVIDER_TIMEOUT_SECONDS,
            )
        elif settings.LLM_PROVIDER == LLMProviderType.OPENAI:
            key = settings.OPENAI_API_KEY.get_secret_value() if settings.OPENAI_API_KEY else None
            return OpenAILLMProvider(
                api_key=key,
                model="gpt-4o-mini",
                timeout_seconds=settings.PROVIDER_TIMEOUT_SECONDS,
            )
        return MockLLMProvider(name="mock-llm")

    @staticmethod
    def create_tts_provider(settings: Settings, language: TargetLanguage) -> BaseTTSProvider:
        if settings.TTS_PROVIDER == TTSProviderType.EDGE_TTS:
            return EdgeTTSProvider(
                voice=settings.TTS_DEFAULT_VOICE,
                language=language,
                timeout_seconds=settings.TTS_TIMEOUT_SECONDS,
            )
        elif settings.TTS_PROVIDER == TTSProviderType.ELEVENLABS:
            key = settings.ELEVENLABS_API_KEY.get_secret_value() if settings.ELEVENLABS_API_KEY else None
            return ElevenLabsTTSProvider(
                api_key=key,
                voice=settings.TTS_DEFAULT_VOICE,
                model_id=settings.ELEVENLABS_MODEL_ID,
                language=language,
                timeout_seconds=settings.TTS_TIMEOUT_SECONDS,
            )
        elif settings.TTS_PROVIDER == TTSProviderType.CARTESIA:
            key = settings.CARTESIA_API_KEY.get_secret_value() if settings.CARTESIA_API_KEY else None
            return CartesiaTTSProvider(
                api_key=key,
                voice=settings.TTS_DEFAULT_VOICE,
                model_id=settings.CARTESIA_MODEL_ID,
                language=language,
                timeout_seconds=settings.TTS_TIMEOUT_SECONDS,
            )
        elif settings.TTS_PROVIDER == TTSProviderType.OPENAI:
            key = settings.OPENAI_API_KEY.get_secret_value() if settings.OPENAI_API_KEY else None
            return OpenAITTSProvider(
                api_key=key,
                voice=settings.TTS_DEFAULT_VOICE,
                language=language,
                timeout_seconds=settings.TTS_TIMEOUT_SECONDS,
            )
        return MockTTSProvider(name="mock-tts", voice="mock-voice", language=language)

    @classmethod
    def create_provider_suite(
        cls, settings: Settings, language: TargetLanguage = TargetLanguage.ENGLISH
    ) -> Tuple[BaseSTTProvider, BaseLLMProvider, BaseTTSProvider]:
        """Convenience method to construct all three providers together."""
        stt = cls.create_stt_provider(settings, language)
        llm = cls.create_llm_provider(settings)
        tts = cls.create_tts_provider(settings, language)
        return stt, llm, tts

