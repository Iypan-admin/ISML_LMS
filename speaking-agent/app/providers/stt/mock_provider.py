"""
Mock STT Provider for unit tests, offline development, and CI environments.
"""

from typing import Optional, Any, List
import asyncio
from app.core.models import TargetLanguage, TranscriptionResult, WordTiming
from app.providers.stt.base import BaseSTTProvider

DEFAULT_MOCK_TRANSCRIPTS = {
    TargetLanguage.GERMAN: "Guten Tag, ich möchte mein Deutsch verbessern.",
    TargetLanguage.FRENCH: "Bonjour, je voudrais pratiquer mon français aujourd'hui.",
    TargetLanguage.SPANISH: "Hola, me gustaría practicar mi conversación en español.",
    TargetLanguage.JAPANESE: "こんにちは、日本語の日常会話を練習したいです。",
    TargetLanguage.ENGLISH: "Hello, I would like to practice speaking English today.",
}


class MockSTTProvider(BaseSTTProvider):
    """Deterministic, mock STT provider requiring no cloud API keys."""

    def __init__(
        self,
        name: str = "mock-stt",
        default_response: Optional[str] = None,
        language: TargetLanguage = TargetLanguage.ENGLISH,
    ):
        super().__init__(name=name, language=language)
        self.default_response = default_response
        self.initialized = False
        self.transcribe_call_count = 0
        self.simulated_latency_seconds = 0.02

    async def initialize(self) -> None:
        self.initialized = True

    async def transcribe(
        self, audio_data: bytes, language: Optional[TargetLanguage] = None
    ) -> TranscriptionResult:
        self.transcribe_call_count += 1
        target_lang = language or self.language

        if self.simulated_latency_seconds > 0:
            await asyncio.sleep(self.simulated_latency_seconds)

        # Check for empty audio
        if not audio_data:
            return TranscriptionResult(
                text="",
                language=target_lang,
                confidence=0.0,
                duration_seconds=0.0,
                latency_ms=self.simulated_latency_seconds * 1000,
                is_empty=True,
                provider_name=self.name,
            )

        text = self.default_response or DEFAULT_MOCK_TRANSCRIPTS.get(
            target_lang, DEFAULT_MOCK_TRANSCRIPTS[TargetLanguage.ENGLISH]
        )

        words: List[WordTiming] = []
        tokens = text.split(" ")
        for i, token in enumerate(tokens):
            words.append(
                WordTiming(
                    word=token,
                    start=round(i * 0.4, 2),
                    end=round((i + 1) * 0.4, 2),
                    confidence=0.98,
                )
            )

        duration = max(len(words) * 0.4, 0.5)

        return TranscriptionResult(
            text=text,
            language=target_lang,
            confidence=0.98,
            duration_seconds=duration,
            latency_ms=round(self.simulated_latency_seconds * 1000, 1),
            words=words,
            is_empty=False,
            provider_name=self.name,
        )

    def get_livekit_stt(self) -> Any:
        class LiveKitSTTMock:
            def __init__(self):
                self.capabilities = {"streaming": True}
        return LiveKitSTTMock()

    async def close(self) -> None:
        self.initialized = False
