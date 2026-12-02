"""
Cartesia TTS Provider for ISML Speaking Agent.
Implements BaseTTSProvider using Cartesia Sonic (sonic-multilingual).
Offers ultra-low latency real-time voice streaming with chunked audio delivery
across German, French, Spanish, Japanese, and English.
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
from app.languages.voice_registry import get_voice_for_language, CARTESIA_VOICE_MAP
from app.providers.tts.base import BaseTTSProvider

logger = logging.getLogger("speaking-agent.tts.cartesia")


class CartesiaTTSProvider(BaseTTSProvider):
    """
    High-performance real-time Text-to-Speech provider powered by Cartesia Sonic.
    Specialized for conversational agents with sub-150ms audio latency.
    """

    BASE_URL = "https://api.cartesia.ai"
    CARTESIA_VERSION = "2024-06-10"

    def __init__(
        self,
        api_key: Optional[str] = None,
        voice: Optional[str] = None,
        model_id: str = "sonic-multilingual",
        language: TargetLanguage = TargetLanguage.ENGLISH,
        timeout_seconds: float = 15.0,
    ):
        resolved_voice = get_voice_for_language("cartesia", language, voice)
        super().__init__(
            name="cartesia",
            voice=resolved_voice,
            language=language,
            sample_rate=24000,
            audio_format="mp3",
        )
        self.api_key = api_key
        self.model_id = model_id
        self.timeout_seconds = timeout_seconds
        self._client: Optional[httpx.AsyncClient] = None

    async def initialize(self) -> None:
        """Validates API credentials and sets up the HTTP client."""
        if not self.api_key or not self.api_key.strip():
            raise ConfigurationError("CARTESIA_API_KEY is required for CartesiaTTSProvider")

        self._client = httpx.AsyncClient(
            base_url=self.BASE_URL,
            timeout=httpx.Timeout(self.timeout_seconds),
            headers={
                "X-API-Key": self.api_key.strip(),
                "Cartesia-Version": self.CARTESIA_VERSION,
                "Content-Type": "application/json",
            },
        )
        logger.info(
            f"CartesiaTTSProvider initialized for language '{self.language.value.upper()}' "
            f"with voice '{self.voice}'"
        )

    def _map_http_error(self, status_code: int, response_text: str) -> Exception:
        """Maps Cartesia HTTP responses to domain exceptions."""
        if status_code in (401, 403):
            return AuthorizationError(
                f"Cartesia authentication failed (HTTP {status_code}). Verify CARTESIA_API_KEY."
            )
        elif status_code == 429:
            return ProviderRateLimitError(
                message=f"Cartesia rate limit exceeded: {response_text}",
                provider_name="cartesia",
                provider_type="TTS",
            )
        elif status_code >= 500:
            return TTSError(
                message=f"Cartesia server error (HTTP {status_code}): {response_text}",
                provider_name="cartesia",
                is_retryable=True,
                status_code=status_code,
            )
        return TTSError(
            message=f"Cartesia API error (HTTP {status_code}): {response_text}",
            provider_name="cartesia",
            is_retryable=False,
            status_code=status_code,
        )

    async def synthesize(self, text: str, voice: Optional[str] = None) -> bytes:
        """Synthesizes text into complete audio bytes via Cartesia REST API."""
        if not text or not text.strip():
            return b""

        if not self._client:
            await self.initialize()

        selected_voice = voice or self.voice
        payload = {
            "model_id": self.model_id,
            "transcript": text.strip(),
            "voice": {
                "mode": "id",
                "id": selected_voice,
            },
            "output_format": {
                "container": "mp3",
                "sample_rate": self.sample_rate,
            },
            "language": self.language.value,
        }

        try:
            response = await self._client.post("/tts/bytes", json=payload)
            if response.status_code != 200:
                raise self._map_http_error(response.status_code, response.text)
            return response.content

        except httpx.TimeoutException as e:
            raise ProviderTimeoutError(
                message=f"Cartesia synthesis request timed out after {self.timeout_seconds}s",
                provider_name="cartesia",
                provider_type="TTS",
            ) from e
        except httpx.RequestError as e:
            raise TTSError(
                message=f"Cartesia transport error: {e}",
                provider_name="cartesia",
                is_retryable=True,
            ) from e

    async def synthesize_stream(
        self, text: str, voice: Optional[str] = None
    ) -> AsyncIterator[bytes]:
        """Asynchronously streams audio chunks from Cartesia."""
        if not text or not text.strip():
            return

        if not self._client:
            await self.initialize()

        selected_voice = voice or self.voice
        payload = {
            "model_id": self.model_id,
            "transcript": text.strip(),
            "voice": {
                "mode": "id",
                "id": selected_voice,
            },
            "output_format": {
                "container": "mp3",
                "sample_rate": self.sample_rate,
            },
            "language": self.language.value,
        }

        try:
            async with self._client.stream("POST", "/tts/bytes", json=payload) as response:
                if response.status_code != 200:
                    body = await response.aread()
                    raise self._map_http_error(response.status_code, body.decode("utf-8", errors="ignore"))

                async for chunk in response.aiter_bytes(chunk_size=4096):
                    if chunk:
                        yield chunk

        except httpx.TimeoutException as e:
            raise ProviderTimeoutError(
                message=f"Cartesia streaming request timed out after {self.timeout_seconds}s",
                provider_name="cartesia",
                provider_type="TTS",
            ) from e
        except httpx.RequestError as e:
            raise TTSError(
                message=f"Cartesia streaming transport error: {e}",
                provider_name="cartesia",
                is_retryable=True,
            ) from e

    async def get_available_voices(self) -> List[Dict[str, Any]]:
        """Queries Cartesia for available voices."""
        if not self._client:
            await self.initialize()

        try:
            resp = await self._client.get("/voices")
            if resp.status_code == 200:
                data = resp.json()
                return [
                    {"id": v["id"], "name": v["name"], "language": v.get("language", "")}
                    for v in data
                ]
            return [{"id": self.voice, "name": self.voice, "language": self.language.value}]
        except Exception as e:
            logger.warning(f"Could not fetch Cartesia voices: {e}")
            return [{"id": self.voice, "name": self.voice, "language": self.language.value}]

    async def validate_configuration(self) -> bool:
        """Validates API credentials against Cartesia voices endpoint."""
        if not self.api_key:
            return False
        if not self._client:
            await self.initialize()
        try:
            resp = await self._client.get("/voices")
            return resp.status_code == 200
        except Exception:
            return False

    async def health_check(self) -> bool:
        return await self.validate_configuration()

    def get_livekit_tts(self) -> Any:
        class LiveKitCartesiaAdapter:
            def __init__(self, voice: str):
                self.voice = voice
        return LiveKitCartesiaAdapter(voice=self.voice)

    async def close(self) -> None:
        if self._client:
            await self._client.aclose()
            self._client = None

