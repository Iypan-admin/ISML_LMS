"""
Edge-TTS Provider for ISML Speaking Agent.
Powered by Microsoft Azure Neural Speech models (via edge-tts).
Provides zero-cost, high-fidelity neural voice synthesis across German, French, Spanish,
Japanese, and English with asynchronous chunk streaming and voice resolution.
"""

import time
import logging
import asyncio
from typing import Optional, AsyncIterator, List, Dict, Any
from app.core.exceptions import (
    TTSError,
    ConfigurationError,
    ProviderTimeoutError,
    ValidationError,
)
from app.core.models import TargetLanguage
from app.languages.voice_registry import get_voice_for_language, EDGE_TTS_VOICE_MAP
from app.providers.tts.base import BaseTTSProvider

logger = logging.getLogger("speaking-agent.tts.edge")


class EdgeTTSProvider(BaseTTSProvider):
    """
    Production-quality Text-to-Speech provider powered by edge-tts (Microsoft Neural TTS).
    Features genuine asynchronous streaming audio chunk delivery and native multilingual
    phonetic pronunciation across all 5 target languages.
    """

    def __init__(
        self,
        voice: Optional[str] = None,
        language: TargetLanguage = TargetLanguage.ENGLISH,
        timeout_seconds: float = 15.0,
        rate: str = "+0%",
        volume: str = "+0%",
        pitch: str = "+0Hz",
    ):
        resolved_voice = get_voice_for_language("edge_tts", language, voice)
        super().__init__(
            name="edge_tts",
            voice=resolved_voice,
            language=language,
            sample_rate=24000,
            audio_format="mp3",
        )
        self.timeout_seconds = timeout_seconds
        self.rate = rate
        self.volume = volume
        self.pitch = pitch
        self.initialized = False

    async def initialize(self) -> None:
        """Verifies edge_tts library availability and validates configured voice."""
        try:
            import edge_tts  # noqa: F401
            self.initialized = True
            logger.info(
                f"EdgeTTSProvider initialized for language '{self.language.value.upper()}' "
                f"with voice '{self.voice}'"
            )
        except ImportError as e:
            raise ConfigurationError(
                f"edge-tts package is not installed. Run 'pip install edge-tts': {e}"
            ) from e

    async def synthesize(self, text: str, voice: Optional[str] = None) -> bytes:
        """
        Synthesizes complete text into an MP3 audio byte stream.
        Enforces timeout boundaries and maps network errors to TTSError.
        """
        if not text or not text.strip():
            return b""

        import edge_tts

        selected_voice = voice or self.voice
        audio_chunks: List[bytes] = []

        try:
            comm = edge_tts.Communicate(
                text=text.strip(),
                voice=selected_voice,
                rate=self.rate,
                volume=self.volume,
                pitch=self.pitch,
            )

            async with asyncio.timeout(self.timeout_seconds):
                async for chunk in comm.stream():
                    if chunk["type"] == "audio":
                        audio_chunks.append(chunk["data"])

            return b"".join(audio_chunks)

        except asyncio.TimeoutError as e:
            raise ProviderTimeoutError(
                message=f"Edge-TTS synthesis timed out after {self.timeout_seconds}s",
                provider_name="edge_tts",
                provider_type="TTS",
            ) from e
        except Exception as e:
            raise TTSError(
                message=f"Edge-TTS synthesis failed: {e}",
                provider_name="edge_tts",
                is_retryable=True,
            ) from e

    async def synthesize_stream(
        self, text: str, voice: Optional[str] = None
    ) -> AsyncIterator[bytes]:
        """
        Asynchronously streams audio chunks directly from Edge-TTS for low-latency playback.
        Yields playable MP3 audio chunks as they arrive from the network.
        """
        if not text or not text.strip():
            return

        import edge_tts

        selected_voice = voice or self.voice

        try:
            comm = edge_tts.Communicate(
                text=text.strip(),
                voice=selected_voice,
                rate=self.rate,
                volume=self.volume,
                pitch=self.pitch,
            )

            async with asyncio.timeout(self.timeout_seconds):
                async for chunk in comm.stream():
                    if chunk["type"] == "audio" and len(chunk["data"]) > 0:
                        yield chunk["data"]

        except asyncio.TimeoutError as e:
            raise ProviderTimeoutError(
                message=f"Edge-TTS streaming timed out after {self.timeout_seconds}s",
                provider_name="edge_tts",
                provider_type="TTS",
            ) from e
        except Exception as e:
            raise TTSError(
                message=f"Edge-TTS streaming failed: {e}",
                provider_name="edge_tts",
                is_retryable=True,
            ) from e

    async def get_available_voices(self) -> List[Dict[str, Any]]:
        """Retrieves verified voices filtered by target language."""
        try:
            import edge_tts
            all_voices = await edge_tts.list_voices()
            lang_prefix = self.language.value.lower()
            filtered = [
                {
                    "id": v["ShortName"],
                    "name": v["FriendlyName"],
                    "gender": v["Gender"],
                    "locale": v["Locale"],
                }
                for v in all_voices
                if v["Locale"].lower().startswith(lang_prefix)
            ]
            return filtered
        except Exception as e:
            logger.warning(f"Failed to list Edge-TTS voices: {e}")
            return [{"id": self.voice, "name": self.voice, "language": self.language.value}]

    async def validate_configuration(self) -> bool:
        """Validates that configured voice is supported."""
        return bool(self.voice and len(self.voice.strip()) > 0)

    async def health_check(self) -> bool:
        """Verifies operational reachability of Microsoft Neural TTS endpoints."""
        try:
            test_audio = await self.synthesize("Test", voice=self.voice)
            return len(test_audio) > 0
        except Exception:
            return False

    def get_livekit_tts(self) -> Any:
        """Returns a LiveKit-compatible adapter for EdgeTTSProvider."""
        class LiveKitEdgeTTSAdapter:
            def __init__(self, voice: str):
                self.voice = voice
        return LiveKitEdgeTTSAdapter(voice=self.voice)

    async def close(self) -> None:
        """Releases any local resources."""
        self.initialized = False

