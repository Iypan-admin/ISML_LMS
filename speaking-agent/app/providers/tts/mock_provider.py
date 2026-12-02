"""
Mock TTS Provider for unit tests, offline development, and deterministic testing.
"""

from typing import Optional, Any, AsyncIterator, List, Dict
import asyncio
from app.providers.tts.base import BaseTTSProvider
from app.core.models import TargetLanguage


class MockTTSProvider(BaseTTSProvider):
    """Deterministic, mock TTS provider requiring no external audio synthesis credits."""

    def __init__(
        self,
        name: str = "mock-tts",
        voice: str = "mock-voice",
        language: Optional[TargetLanguage] = None,
    ):
        super().__init__(name=name, voice=voice, language=language)
        self.initialized = False
        self.synthesize_call_count = 0
        self.stream_call_count = 0
        self.simulated_latency_seconds = 0.02
        # 1 second of silent 16kHz 16-bit mono PCM (32000 bytes)
        self.dummy_pcm_audio = b"\x00" * 32000

    async def initialize(self) -> None:
        self.initialized = True

    async def synthesize(self, text: str, voice: Optional[str] = None) -> bytes:
        if not text or not text.strip():
            return b""
        self.synthesize_call_count += 1
        if self.simulated_latency_seconds > 0:
            await asyncio.sleep(self.simulated_latency_seconds)
        return self.dummy_pcm_audio

    async def synthesize_stream(
        self, text: str, voice: Optional[str] = None
    ) -> AsyncIterator[bytes]:
        if not text or not text.strip():
            return
        self.stream_call_count += 1
        if self.simulated_latency_seconds > 0:
            await asyncio.sleep(self.simulated_latency_seconds)

        chunk_size = 4000
        for i in range(0, len(self.dummy_pcm_audio), chunk_size):
            yield self.dummy_pcm_audio[i:i + chunk_size]
            await asyncio.sleep(0.005)

    async def get_available_voices(self) -> List[Dict[str, Any]]:
        return [
            {"id": "mock-voice-en", "name": "Mock English", "language": "en"},
            {"id": "mock-voice-de", "name": "Mock German", "language": "de"},
            {"id": "mock-voice-fr", "name": "Mock French", "language": "fr"},
            {"id": "mock-voice-es", "name": "Mock Spanish", "language": "es"},
            {"id": "mock-voice-ja", "name": "Mock Japanese", "language": "ja"},
        ]

    def get_livekit_tts(self) -> Any:
        class LiveKitTTSMock:
            def __init__(self):
                self.capabilities = {"streaming": True}
        return LiveKitTTSMock()

    async def close(self) -> None:
        self.initialized = False

