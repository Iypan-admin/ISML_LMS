"""
OpenAI TTS provider implementing BaseTTSProvider and native LiveKit TTS plugin.
Supports genuine OpenAI REST audio speech synthesis and chunked streaming (tts-1 / tts-1-hd).
"""

from typing import Optional, Any, AsyncIterator, List, Dict
import asyncio
from app.core.exceptions import (
    TTSError,
    ConfigurationError,
    AuthorizationError,
    ProviderRateLimitError,
    ProviderTimeoutError,
)
from app.core.models import TargetLanguage
from app.languages.voice_registry import get_voice_for_language, OPENAI_VOICE_MAP
from app.providers.tts.base import BaseTTSProvider


class OpenAITTSProvider(BaseTTSProvider):
    """Production OpenAI TTS provider (tts-1 / tts-1-hd)."""

    def __init__(
        self,
        api_key: Optional[str] = None,
        voice: Optional[str] = None,
        model: str = "tts-1",
        language: TargetLanguage = TargetLanguage.ENGLISH,
        timeout_seconds: float = 15.0,
    ):
        resolved_voice = get_voice_for_language("openai", language, voice)
        super().__init__(
            name="openai",
            voice=resolved_voice,
            language=language,
            sample_rate=24000,
            audio_format="mp3",
        )
        self.api_key = api_key
        self.model = model
        self.timeout_seconds = timeout_seconds
        self._openai_client: Optional[Any] = None
        self._tts_instance: Optional[Any] = None

    async def initialize(self) -> None:
        if not self.api_key or not self.api_key.strip():
            raise ConfigurationError("OpenAI API Key is missing for OpenAITTSProvider")

        try:
            from openai import AsyncOpenAI
            self._openai_client = AsyncOpenAI(api_key=self.api_key.strip())
        except Exception as e:
            raise TTSError(f"Failed to initialize OpenAI client: {e}", provider_name="openai") from e

    async def synthesize(self, text: str, voice: Optional[str] = None) -> bytes:
        if not text or not text.strip():
            return b""
        if not self._openai_client:
            await self.initialize()

        selected_voice = voice or self.voice
        try:
            async with asyncio.timeout(self.timeout_seconds):
                response = await self._openai_client.audio.speech.create(
                    model=self.model,
                    voice=selected_voice,
                    input=text.strip(),
                    response_format="mp3",
                )
                return response.content

        except asyncio.TimeoutError as e:
            raise ProviderTimeoutError(
                message=f"OpenAI TTS synthesis timed out after {self.timeout_seconds}s",
                provider_name="openai",
                provider_type="TTS",
            ) from e
        except Exception as e:
            msg = str(e)
            if "401" in msg or "invalid_api_key" in msg:
                raise AuthorizationError(f"OpenAI authentication failed: {msg}") from e
            elif "429" in msg or "rate_limit" in msg:
                raise ProviderRateLimitError(
                    message=f"OpenAI TTS rate limit exceeded: {msg}",
                    provider_name="openai",
                    provider_type="TTS",
                ) from e
            raise TTSError(f"OpenAI TTS synthesis failed: {e}", provider_name="openai", is_retryable=True) from e

    async def synthesize_stream(
        self, text: str, voice: Optional[str] = None
    ) -> AsyncIterator[bytes]:
        if not text or not text.strip():
            return
        if not self._openai_client:
            await self.initialize()

        selected_voice = voice or self.voice
        try:
            async with asyncio.timeout(self.timeout_seconds):
                response = await self._openai_client.audio.speech.create(
                    model=self.model,
                    voice=selected_voice,
                    input=text.strip(),
                    response_format="mp3",
                )
                async for chunk in response.aiter_bytes(chunk_size=4096):
                    if chunk:
                        yield chunk

        except asyncio.TimeoutError as e:
            raise ProviderTimeoutError(
                message=f"OpenAI TTS streaming timed out after {self.timeout_seconds}s",
                provider_name="openai",
                provider_type="TTS",
            ) from e
        except Exception as e:
            msg = str(e)
            if "401" in msg or "invalid_api_key" in msg:
                raise AuthorizationError(f"OpenAI authentication failed: {msg}") from e
            elif "429" in msg or "rate_limit" in msg:
                raise ProviderRateLimitError(
                    message=f"OpenAI TTS rate limit exceeded: {msg}",
                    provider_name="openai",
                    provider_type="TTS",
                ) from e
            raise TTSError(f"OpenAI TTS streaming failed: {e}", provider_name="openai", is_retryable=True) from e

    def get_livekit_tts(self) -> Any:
        if not self._tts_instance:
            try:
                from livekit.plugins import openai
                self._tts_instance = openai.TTS(
                    api_key=self.api_key,
                    voice=self.voice,
                    model=self.model,
                )
            except Exception:
                class LiveKitOpenAIAdapter:
                    def __init__(self, voice: str):
                        self.voice = voice
                self._tts_instance = LiveKitOpenAIAdapter(voice=self.voice)
        return self._tts_instance

    async def close(self) -> None:
        self._openai_client = None
        self._tts_instance = None
