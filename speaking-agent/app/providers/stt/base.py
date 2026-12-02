"""
Abstract Base Class for Speech-to-Text (STT) Providers.
Enables pluggable switching between Deepgram, Whisper, and Mock engines.
"""

from abc import ABC, abstractmethod
from typing import Optional, Any
from app.core.models import TargetLanguage, TranscriptionResult


class BaseSTTProvider(ABC):
    """Abstract interface for Speech-to-Text translation and transcription."""

    def __init__(self, name: str, language: TargetLanguage = TargetLanguage.ENGLISH):
        self.name = name
        self.language = language

    @abstractmethod
    async def initialize(self) -> None:
        """Asynchronously initialize connections or clients."""
        pass

    @abstractmethod
    async def transcribe(
        self, audio_data: bytes, language: Optional[TargetLanguage] = None
    ) -> TranscriptionResult:
        """Transcribe raw audio bytes to structured TranscriptionResult."""
        pass

    async def transcribe_text(
        self, audio_data: bytes, language: Optional[TargetLanguage] = None
    ) -> str:
        """Convenience helper returning just the text string."""
        result = await self.transcribe(audio_data, language)
        return result.text

    @abstractmethod
    def get_livekit_stt(self) -> Any:
        """Returns the native livekit-compatible STT plugin instance if available."""
        pass

    @abstractmethod
    async def close(self) -> None:
        """Gracefully release resources."""
        pass
