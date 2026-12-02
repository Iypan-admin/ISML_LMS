"""
Deepgram Speech-to-Text provider implementing genuine REST API audio transcription
and native LiveKit WebRTC streaming STT plugin for all 5 target languages.
"""

import time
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

logger = logging.getLogger("speaking-agent.stt.deepgram")

# Canonical Deepgram BCP-47 language codes
DEEPGRAM_LANG_MAP: Dict[TargetLanguage, str] = {
    TargetLanguage.GERMAN: "de",
    TargetLanguage.FRENCH: "fr",
    TargetLanguage.SPANISH: "es",
    TargetLanguage.JAPANESE: "ja",
    TargetLanguage.ENGLISH: "en-US",
}

DEEPGRAM_API_URL = "https://api.deepgram.com/v1/listen"


class DeepgramSTTProvider(BaseSTTProvider):
    """
    Production Deepgram STT provider supporting Nova-2 / Nova-3 models
    across German, French, Spanish, Japanese, and English.
    """

    def __init__(
        self,
        api_key: Optional[str] = None,
        language: TargetLanguage = TargetLanguage.ENGLISH,
        model: str = "nova-2",
        timeout_seconds: float = 10.0,
    ):
        super().__init__(name="deepgram", language=language)
        self.api_key = api_key
        self.model = model
        self.timeout_seconds = timeout_seconds
        self._stt_instance: Optional[Any] = None
        self._http_client: Optional[httpx.AsyncClient] = None

    async def initialize(self) -> None:
        """Initializes both the HTTP REST client and LiveKit plugin instance."""
        if not self.api_key or not self.api_key.strip():
            raise ConfigurationError("Deepgram API Key is required for DeepgramSTTProvider")

        if not self._http_client:
            self._http_client = httpx.AsyncClient(
                timeout=httpx.Timeout(self.timeout_seconds, connect=5.0),
                headers={
                    "Authorization": f"Token {self.api_key.strip()}",
                    "User-Agent": "ISML-Speaking-Agent/1.0",
                },
            )

        try:
            from livekit.plugins import deepgram
            dg_lang = DEEPGRAM_LANG_MAP.get(self.language, "en-US")
            self._stt_instance = deepgram.STT(
                api_key=self.api_key.strip(),
                language=dg_lang,
                model=self.model,
            )
        except Exception as e:
            logger.warning(f"LiveKit Deepgram STT plugin deferred: {e}")

    async def transcribe(
        self, audio_data: bytes, language: Optional[TargetLanguage] = None
    ) -> TranscriptionResult:
        """
        Executes genuine audio transcription via Deepgram's REST API.
        Enforces language-specific settings, error handling, rate-limit detection, and retries.
        """
        if not self.api_key:
            raise ConfigurationError("Deepgram API Key is not configured")

        if not self._http_client:
            await self.initialize()

        target_lang = language or self.language

        # Input boundary validation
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

        dg_lang = DEEPGRAM_LANG_MAP.get(target_lang, "en-US")

        # Query parameters tailored for educational language accuracy
        query_params = {
            "model": self.model,
            "language": dg_lang,
            "smart_format": "true",
            "punctuate": "true",
            "profanity_filter": "false",
        }

        # Determine appropriate Content-Type with container format auto-detection
        if audio_data[:4] == b"RIFF":
            content_type = "audio/wav"
        elif audio_data[:3] == b"ID3" or audio_data[:2] in (b"\xff\xfb", b"\xff\xf3", b"\xff\xf2"):
            content_type = "audio/mp3"
        elif audio_data[:4] == b"OggS":
            content_type = "audio/ogg"
        elif audio_data[:4] == b"fLaC":
            content_type = "audio/flac"
        else:
            # Raw linear16 PCM fallback header
            content_type = "audio/raw;encoding=linear16;sample_rate=16000;channels=1"

        headers = {"Content-Type": content_type}

        t0 = time.perf_counter()
        response_json = await self._execute_transcription_request(
            params=query_params, headers=headers, data=audio_data
        )
        latency_ms = (time.perf_counter() - t0) * 1000

        # Parse structured results
        result = self._parse_deepgram_response(
            response_json=response_json,
            target_lang=target_lang,
            latency_ms=latency_ms,
        )

        logger.info(
            f"Deepgram STT completed | Lang: {target_lang.value} | "
            f"Latency: {latency_ms:.1f}ms | Confidence: {result.confidence:.2f} | Words: {len(result.words)}"
        )
        return result

    @async_retry_with_backoff(max_retries=3, initial_delay=0.4, backoff_factor=2.0)
    async def _execute_transcription_request(
        self, params: Dict[str, Any], headers: Dict[str, str], data: bytes
    ) -> Dict[str, Any]:
        """Performs the HTTP request with categorized error translation and backoff."""
        assert self._http_client is not None

        try:
            resp = await self._http_client.post(
                DEEPGRAM_API_URL,
                params=params,
                headers=headers,
                content=data,
            )

            if resp.status_code in (401, 403):
                raise AuthorizationError(
                    f"Deepgram authentication failed (HTTP {resp.status_code}). Check DEEPGRAM_API_KEY."
                )

            if resp.status_code == 429:
                retry_after_str = resp.headers.get("Retry-After", "2.0")
                try:
                    retry_after = float(retry_after_str)
                except ValueError:
                    retry_after = 2.0
                raise ProviderRateLimitError(
                    "Deepgram rate limit reached",
                    provider_name="deepgram",
                    provider_type="STT",
                    retry_after_seconds=retry_after,
                )

            if resp.status_code >= 500:
                raise STTError(
                    f"Deepgram server error (HTTP {resp.status_code})",
                    provider_name="deepgram",
                    is_retryable=True,
                    status_code=resp.status_code,
                )

            if resp.status_code != 200:
                raise STTError(
                    f"Deepgram transcription failed (HTTP {resp.status_code}): {resp.text[:200]}",
                    provider_name="deepgram",
                    is_retryable=False,
                    status_code=resp.status_code,
                )

            return resp.json()

        except httpx.TimeoutException as exc:
            raise ProviderTimeoutError(
                f"Deepgram transcription request timed out after {self.timeout_seconds}s",
                provider_name="deepgram",
                provider_type="STT",
            ) from exc

        except httpx.NetworkError as exc:
            raise STTError(
                f"Deepgram network connection failed: {exc}",
                provider_name="deepgram",
                is_retryable=True,
            ) from exc

    def _parse_deepgram_response(
        self, response_json: Dict[str, Any], target_lang: TargetLanguage, latency_ms: float
    ) -> TranscriptionResult:
        """Parses Deepgram JSON into a validated TranscriptionResult model."""
        try:
            channels = response_json.get("results", {}).get("channels", [])
            if not channels:
                return TranscriptionResult(
                    text="",
                    language=target_lang,
                    confidence=0.0,
                    latency_ms=round(latency_ms, 1),
                    is_empty=True,
                    provider_name=self.name,
                )

            alternatives = channels[0].get("alternatives", [])
            if not alternatives:
                return TranscriptionResult(
                    text="",
                    language=target_lang,
                    confidence=0.0,
                    latency_ms=round(latency_ms, 1),
                    is_empty=True,
                    provider_name=self.name,
                )

            alt = alternatives[0]
            transcript = (alt.get("transcript") or "").strip()
            confidence = float(alt.get("confidence", 1.0))

            words_data = alt.get("words", [])
            words: List[WordTiming] = []
            for w in words_data:
                words.append(
                    WordTiming(
                        word=w.get("word", ""),
                        start=round(float(w.get("start", 0.0)), 2),
                        end=round(float(w.get("end", 0.0)), 2),
                        confidence=round(float(w.get("confidence", 1.0)), 2),
                    )
                )

            metadata = response_json.get("metadata", {})
            duration = float(metadata.get("duration", 0.0))
            if duration <= 0.0 and words:
                duration = words[-1].end

            return TranscriptionResult(
                text=transcript,
                language=target_lang,
                confidence=round(confidence, 2),
                duration_seconds=round(duration, 2),
                latency_ms=round(latency_ms, 1),
                words=words,
                is_empty=len(transcript) == 0,
                provider_name=self.name,
                metadata={"model": metadata.get("model", self.model)},
            )

        except Exception as e:
            logger.error(f"Failed to parse Deepgram response: {e}")
            raise STTError(
                f"Malformed Deepgram API response format: {e}",
                provider_name="deepgram",
            ) from e

    def get_livekit_stt(self) -> Any:
        """Returns the LiveKit streaming STT instance."""
        if not self._stt_instance and self.api_key:
            from livekit.plugins import deepgram
            dg_lang = DEEPGRAM_LANG_MAP.get(self.language, "en-US")
            self._stt_instance = deepgram.STT(
                api_key=self.api_key.strip(),
                language=dg_lang,
                model=self.model,
            )
        return self._stt_instance

    async def close(self) -> None:
        """Closes HTTP client and releases resources."""
        if self._http_client:
            await self._http_client.aclose()
            self._http_client = None
        self._stt_instance = None
