"""
Abstract Base Class for Text-to-Speech (TTS) Providers.
Enables pluggable switching between ElevenLabs, Cartesia, Edge-TTS, OpenAI TTS, and Mock engines.
Supports full-audio synthesis, asynchronous streaming chunk delivery, voice discovery,
and health validation.
"""

from abc import ABC, abstractmethod
from typing import Optional, Any, AsyncIterator, List, Dict
from app.core.models import TargetLanguage


class BaseTTSProvider(ABC):
    """Abstract interface for Text-to-Speech audio synthesis."""

    def __init__(
        self,
        name: str,
        voice: str = "alloy",
        language: Optional[TargetLanguage] = None,
        sample_rate: int = 24000,
        audio_format: str = "mp3",
    ):
        self.name = name
        self.voice = voice
        self.language = language or TargetLanguage.ENGLISH
        self.sample_rate = sample_rate
        self.audio_format = audio_format

    @abstractmethod
    async def initialize(self) -> None:
        """Initialize connection or validate credentials."""
        pass

    @abstractmethod
    async def synthesize(self, text: str, voice: Optional[str] = None) -> bytes:
        """Synthesize complete text into audio bytes (e.g. MP3 or PCM)."""
        pass

    @abstractmethod
    async def synthesize_stream(
        self, text: str, voice: Optional[str] = None
    ) -> AsyncIterator[bytes]:
        """Asynchronously streams audio chunks for low-latency playback."""
        pass

    async def get_available_voices(self) -> List[Dict[str, Any]]:
        """Returns the list of available voices from provider metadata."""
        return [{"id": self.voice, "name": self.voice, "language": self.language.value}]

    async def validate_configuration(self) -> bool:
        """Validates that necessary credentials, endpoints, and options are sound."""
        return True

    async def health_check(self) -> bool:
        """Verifies operational availability of the provider."""
        try:
            sample = await self.synthesize("Hi", voice=self.voice)
            return len(sample) > 0
        except Exception:
            return False

    @abstractmethod
    def get_livekit_tts(self) -> Any:
        """Returns the native livekit-compatible TTS plugin instance if available."""
        pass

    @abstractmethod
    async def close(self) -> None:
        """Gracefully release client resources."""
        pass

