"""
OpenAI Whisper Speech-to-Text provider implementing genuine REST API audio transcription
and native LiveKit WebRTC streaming STT plugin for the 5 target languages.
"""

import time
import io
import logging
from typing import Optional, Any, List, Dict
import httpx

from app.core.models import TargetLanguage, TranscriptionResult, WordTiming
from app.core.exceptions import (
    STTError,
    ConfigurationError,
    AuthorizationError,
    ValidationError,
    ProviderTimeoutError,
    ProviderRateLimitError,
)
from app.core.retry import async_retry_with_backoff
from app.providers.stt.base import BaseSTTProvider

logger = logging.getLogger("speaking-agent.stt.whisper")

# ISO-639-1 language codes for Whisper
WHISPER_LANG_MAP: Dict[TargetLanguage, str] = {
    TargetLanguage.GERMAN: "de",
    TargetLanguage.FRENCH: "fr",
    TargetLanguage.SPANISH: "es",
    TargetLanguage.JAPANESE: "ja",
    TargetLanguage.ENGLISH: "en",
}

OPENAI_TRANSCRIPTION_URL = "https://api.openai.com/v1/audio/transcriptions"


class WhisperSTTProvider(BaseSTTProvider):
    """Production OpenAI Whisper STT provider supporting whisper-1 model."""

    def __init__(
        self,
        api_key: Optional[str] = None,
        language: TargetLanguage = TargetLanguage.ENGLISH,
        model: str = "whisper-1",
        timeout_seconds: float = 15.0,
    ):
        super().__init__(name="whisper", language=language)
        self.api_key = api_key
        self.model = model
        self.timeout_seconds = timeout_seconds
        self._stt_instance: Optional[Any] = None
        self._http_client: Optional[httpx.AsyncClient] = None

    async def initialize(self) -> None:
        """Initializes HTTP client and LiveKit plugin instance."""
        if not self.api_key or not self.api_key.strip():
            raise ConfigurationError("OpenAI API Key is required for WhisperSTTProvider")

        if not self._http_client:
            self._http_client = httpx.AsyncClient(
                timeout=httpx.Timeout(self.timeout_seconds, connect=5.0),
                headers={
                    "Authorization": f"Bearer {self.api_key.strip()}",
                    "User-Agent": "ISML-Speaking-Agent/1.0",
                },
            )

        try:
            from livekit.plugins import openai
            self._stt_instance = openai.STT(
                api_key=self.api_key.strip(),
                model=self.model,
            )
        except Exception as e:
            logger.warning(f"LiveKit Whisper STT plugin deferred: {e}")

    async def transcribe(
        self, audio_data: bytes, language: Optional[TargetLanguage] = None
    ) -> TranscriptionResult:
        """Executes audio transcription via OpenAI's Whisper REST API."""
        if not self.api_key:
            raise ConfigurationError("OpenAI API Key is not configured for Whisper")

        if not self._http_client:
            await self.initialize()

        target_lang = language or self.language

        if not audio_data or len(audio_data) == 0:
            return TranscriptionResult(
                text="",
                language=target_lang,
                confidence=0.0,
                duration_seconds=0.0,
                latency_ms=0.0,
                is_empty=True,
                provider_name=self.name,
            )

        if len(audio_data) < 64:
            raise ValidationError(
                f"Audio payload too small ({len(audio_data)} bytes) to contain valid speech."
            )

        iso_lang = WHISPER_LANG_MAP.get(target_lang, "en")

        # Prepare multipart/form-data payload
        filename = "audio.wav" if audio_data[:4] == b"RIFF" else "audio.pcm"
        files = {
            "file": (filename, audio_data, "audio/wav" if filename == "audio.wav" else "application/octet-stream")
        }
        data = {
            "model": self.model,
            "language": iso_lang,
            "response_format": "verbose_json",
            "temperature": "0.0",
        }

        t0 = time.perf_counter()
        response_json = await self._execute_transcription_request(data=data, files=files)
        latency_ms = (time.perf_counter() - t0) * 1000

        result = self._parse_whisper_response(
            response_json=response_json,
            target_lang=target_lang,
            latency_ms=latency_ms,
        )

        logger.info(
            f"Whisper STT completed | Lang: {target_lang.value} | "
            f"Latency: {latency_ms:.1f}ms | Words: {len(result.words)}"
        )
        return result

    @async_retry_with_backoff(max_retries=3, initial_delay=0.5, backoff_factor=2.0)
    async def _execute_transcription_request(
        self, data: Dict[str, Any], files: Dict[str, Any]
    ) -> Dict[str, Any]:
        """Sends multipart audio request to OpenAI with error handling and backoff."""
        assert self._http_client is not None

        try:
            resp = await self._http_client.post(
                OPENAI_TRANSCRIPTION_URL,
                data=data,
                files=files,
            )

            if resp.status_code in (401, 403):
                raise AuthorizationError(
                    f"OpenAI authentication failed (HTTP {resp.status_code}). Check OPENAI_API_KEY."
                )

            if resp.status_code == 429:
                retry_after_str = resp.headers.get("Retry-After", "2.0")
                try:
                    retry_after = float(retry_after_str)
                except ValueError:
                    retry_after = 2.0
                raise ProviderRateLimitError(
                    "OpenAI Whisper rate limit reached",
                    provider_name="whisper",
                    provider_type="STT",
                    retry_after_seconds=retry_after,
                )

            if resp.status_code >= 500:
                raise STTError(
                    f"OpenAI server error (HTTP {resp.status_code})",
                    provider_name="whisper",
                    is_retryable=True,
                    status_code=resp.status_code,
                )

            if resp.status_code != 200:
                raise STTError(
                    f"Whisper transcription failed (HTTP {resp.status_code}): {resp.text[:200]}",
                    provider_name="whisper",
                    is_retryable=False,
                    status_code=resp.status_code,
                )

            return resp.json()

        except httpx.TimeoutException as exc:
            raise ProviderTimeoutError(
                f"Whisper transcription timed out after {self.timeout_seconds}s",
                provider_name="whisper",
                provider_type="STT",
            ) from exc

        except httpx.NetworkError as exc:
            raise STTError(
                f"Whisper network connection failed: {exc}",
                provider_name="whisper",
                is_retryable=True,
            ) from exc

    def _parse_whisper_response(
        self, response_json: Dict[str, Any], target_lang: TargetLanguage, latency_ms: float
    ) -> TranscriptionResult:
        """Parses OpenAI verbose_json into TranscriptionResult."""
        try:
            text = (response_json.get("text") or "").strip()
            duration = float(response_json.get("duration", 0.0))

            words_data = response_json.get("words", [])
            words: List[WordTiming] = []
            for w in words_data:
                words.append(
                    WordTiming(
                        word=w.get("word", ""),
                        start=round(float(w.get("start", 0.0)), 2),
                        end=round(float(w.get("end", 0.0)), 2),
                        confidence=1.0,
                    )
                )

            return TranscriptionResult(
                text=text,
                language=target_lang,
                confidence=0.95,
                duration_seconds=round(duration, 2),
                latency_ms=round(latency_ms, 1),
                words=words,
                is_empty=len(text) == 0,
                provider_name=self.name,
                metadata={"model": self.model},
            )

        except Exception as e:
            logger.error(f"Failed to parse Whisper response: {e}")
            raise STTError(
                f"Malformed Whisper API response format: {e}",
                provider_name="whisper",
            ) from e

    def get_livekit_stt(self) -> Any:
        if not self._stt_instance and self.api_key:
            from livekit.plugins import openai
            self._stt_instance = openai.STT(
                api_key=self.api_key.strip(),
                model=self.model,
            )
        return self._stt_instance

    async def close(self) -> None:
        if self._http_client:
            await self._http_client.aclose()
            self._http_client = None
        self._stt_instance = None

