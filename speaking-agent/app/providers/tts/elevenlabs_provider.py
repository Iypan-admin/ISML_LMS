"""
ElevenLabs TTS Provider for ISML Speaking Agent.
Implements BaseTTSProvider with genuine cloud REST and chunked HTTP streaming support.
Supports eleven_multilingual_v2 and eleven_turbo_v2_5 across German, French, Spanish,
Japanese, and English with strict authentication, quota, rate-limit, and timeout handling.
"""

import time
import logging
import asyncio
from typing import Optional, AsyncIterator, List, Dict, Any
import httpx

from app.core.exceptions import (
    TTSError,
    ConfigurationError,
    AuthorizationError,
    ProviderRateLimitError,
    ProviderTimeoutError,
)
from app.core.models import TargetLanguage
from app.languages.voice_registry import get_voice_for_language, ELEVENLABS_VOICE_MAP
from app.providers.tts.base import BaseTTSProvider

logger = logging.getLogger("speaking-agent.tts.elevenlabs")


class ElevenLabsTTSProvider(BaseTTSProvider):
    """
    Commercial enterprise Text-to-Speech provider using ElevenLabs API.
    Provides premium natural human cadence and prosody across all 5 languages.
    """

    BASE_URL = "https://api.elevenlabs.io/v1"

    def __init__(
        self,
        api_key: Optional[str] = None,
        voice: Optional[str] = None,
        model_id: str = "eleven_multilingual_v2",
        language: TargetLanguage = TargetLanguage.ENGLISH,
        timeout_seconds: float = 15.0,
        stability: float = 0.5,
        similarity_boost: float = 0.75,
    ):
        resolved_voice = get_voice_for_language("elevenlabs", language, voice)
        super().__init__(
            name="elevenlabs",
            voice=resolved_voice,
            language=language,
            sample_rate=24000,
            audio_format="mp3",
        )
        self.api_key = api_key
        self.model_id = model_id
        self.timeout_seconds = timeout_seconds
        self.stability = stability
        self.similarity_boost = similarity_boost
        self._client: Optional[httpx.AsyncClient] = None

    async def initialize(self) -> None:
        """Validates API credentials and prepares HTTP client."""
        if not self.api_key or not self.api_key.strip():
            raise ConfigurationError("ELEVENLABS_API_KEY is required for ElevenLabsTTSProvider")

        self._client = httpx.AsyncClient(
            base_url=self.BASE_URL,
            timeout=httpx.Timeout(self.timeout_seconds),
            headers={
                "xi-api-key": self.api_key.strip(),
                "Content-Type": "application/json",
            },
        )
        logger.info(
            f"ElevenLabsTTSProvider initialized for language '{self.language.value.upper()}' "
            f"with voice '{self.voice}' (model: {self.model_id})"
        )

    def _map_http_error(self, status_code: int, response_text: str) -> Exception:
        """Translates ElevenLabs HTTP status codes into domain exceptions."""
        if status_code in (401, 403):
            return AuthorizationError(
                f"ElevenLabs authentication failed (HTTP {status_code}). Verify ELEVENLABS_API_KEY."
            )
        elif status_code == 402:
            return TTSError(
                message="ElevenLabs credit quota exhausted (HTTP 402). Please top up credits.",
                provider_name="elevenlabs",
                is_retryable=False,
                status_code=402,
            )
        elif status_code == 429:
            return ProviderRateLimitError(
                message=f"ElevenLabs rate limit exceeded: {response_text}",
                provider_name="elevenlabs",
                provider_type="TTS",
            )
        elif status_code >= 500:
            return TTSError(
                message=f"ElevenLabs server error (HTTP {status_code}): {response_text}",
                provider_name="elevenlabs",
                is_retryable=True,
                status_code=status_code,
            )
        return TTSError(
            message=f"ElevenLabs API error (HTTP {status_code}): {response_text}",
            provider_name="elevenlabs",
            is_retryable=False,
            status_code=status_code,
        )

    async def synthesize(self, text: str, voice: Optional[str] = None) -> bytes:
        """Synthesizes text into complete audio bytes via ElevenLabs REST API."""
        if not text or not text.strip():
            return b""

        if not self._client:
            await self.initialize()

        selected_voice = voice or self.voice
        url = f"/text-to-speech/{selected_voice}"
        payload = {
            "text": text.strip(),
            "model_id": self.model_id,
            "voice_settings": {
                "stability": self.stability,
                "similarity_boost": self.similarity_boost,
            },
        }

        try:
            response = await self._client.post(url, json=payload)
            if response.status_code != 200:
                raise self._map_http_error(response.status_code, response.text)
            return response.content

        except httpx.TimeoutException as e:
            raise ProviderTimeoutError(
                message=f"ElevenLabs synthesis request timed out after {self.timeout_seconds}s",
                provider_name="elevenlabs",
                provider_type="TTS",
            ) from e
        except httpx.RequestError as e:
            raise TTSError(
                message=f"ElevenLabs transport error: {e}",
                provider_name="elevenlabs",
                is_retryable=True,
            ) from e

    async def synthesize_stream(
        self, text: str, voice: Optional[str] = None
    ) -> AsyncIterator[bytes]:
        """Asynchronously streams MP3 audio chunks from ElevenLabs chunked streaming endpoint."""
        if not text or not text.strip():
            return

        if not self._client:
            await self.initialize()

        selected_voice = voice or self.voice
        url = f"/text-to-speech/{selected_voice}/stream"
        payload = {
            "text": text.strip(),
            "model_id": self.model_id,
            "voice_settings": {
                "stability": self.stability,
                "similarity_boost": self.similarity_boost,
            },
        }

        try:
            async with self._client.stream("POST", url, json=payload) as response:
                if response.status_code != 200:
                    body = await response.aread()
                    raise self._map_http_error(response.status_code, body.decode("utf-8", errors="ignore"))

                async for chunk in response.aiter_bytes(chunk_size=4096):
                    if chunk:
                        yield chunk

        except httpx.TimeoutException as e:
            raise ProviderTimeoutError(
                message=f"ElevenLabs streaming request timed out after {self.timeout_seconds}s",
                provider_name="elevenlabs",
                provider_type="TTS",
            ) from e
        except httpx.RequestError as e:
            raise TTSError(
                message=f"ElevenLabs streaming transport error: {e}",
                provider_name="elevenlabs",
                is_retryable=True,
            ) from e

    async def get_available_voices(self) -> List[Dict[str, Any]]:
        """Queries ElevenLabs API for available voices."""
        if not self._client:
            await self.initialize()

        try:
            resp = await self._client.get("/voices")
            if resp.status_code == 200:
                data = resp.json()
                return [
                    {
                        "id": v["voice_id"],
                        "name": v["name"],
                        "category": v.get("category", "premade"),
                        "labels": v.get("labels", {}),
                    }
                    for v in data.get("voices", [])
                ]
            return [{"id": self.voice, "name": self.voice, "language": self.language.value}]
        except Exception as e:
            logger.warning(f"Could not fetch ElevenLabs voices: {e}")
            return [{"id": self.voice, "name": self.voice, "language": self.language.value}]

    async def validate_configuration(self) -> bool:
        """Validates API credentials against ElevenLabs user endpoint."""
        if not self.api_key:
            return False
        if not self._client:
            await self.initialize()
        try:
            resp = await self._client.get("/user")
            return resp.status_code == 200
        except Exception:
            return False

    async def health_check(self) -> bool:
        """Perifies service health."""
        return await self.validate_configuration()

    def get_livekit_tts(self) -> Any:
        """Returns LiveKit ElevenLabs plugin or compatible adapter."""
        class LiveKitElevenLabsAdapter:
            def __init__(self, voice: str, model_id: str):
                self.voice = voice
                self.model_id = model_id
        return LiveKitElevenLabsAdapter(voice=self.voice, model_id=self.model_id)

    async def close(self) -> None:
        """Releases the underlying HTTP client."""
        if self._client:
            await self._client.aclose()
            self._client = None

