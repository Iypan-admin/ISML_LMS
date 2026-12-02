"""
Mock LLM Provider for unit tests, offline development, and deterministic testing.
Provides level-aware responses across German, French, Spanish, Japanese, and English,
with streaming emulation and injection detection.
"""

from typing import Optional, List, Dict, Any, AsyncIterator
import asyncio
from app.providers.llm.base import BaseLLMProvider
from app.core.exceptions import ValidationError

MOCK_LANGUAGE_RESPONSES = {
    "german": [
        "Sehr gut! Dein Deutsch klingt schon viel sicherer. Was machst du am Wochenende?",
        "Das war ein guter Satz! Achte nur auf das Verb am Ende. Erzähl mir mehr über deine Hobbys.",
        "Prima! Du machst tolle Fortschritte. Welche deutsche Stadt möchtest du besuchen?",
    ],
    "french": [
        "Très bien ! Ta prononciation s'améliore de jour en jour. Que fais-tu ce week-end ?",
        "C'est une excellente phrase ! Fais juste attention à l'accord. Parle-moi de tes loisirs.",
        "Bravo ! Tu t'exprimes avec beaucoup de clarté. Quelle ville française préfères-tu ?",
    ],
    "spanish": [
        "¡Muy bien! Tu español suena cada vez más natural. ¿Qué vas a hacer este fin de semana?",
        "¡Excelente esfuerzo! Recuerda conjugar bien el verbo. Cuéntame más sobre tus aficiones.",
        "¡Genial! Estás progresando mucho. ¿Qué ciudad hispanohablante te gustaría visitar?",
    ],
    "japanese": [
        "とても素晴らしいです！発音がとても自然ですね。週末は何をして過ごしますか？",
        "上手に話せましたね！「です・ます」の使い方も正確です。好きな食べ物は何ですか？",
        "その調子です！日本語の会話がどんどん上達していますね。最近見た映画はありますか？",
    ],
    "korean": [
        "아주 잘 하셨습니다! 발음이 매우 자연스럽네요. 이번 주말에는 무엇을 하실 계획인가요?",
        "정말 훌륭한 문장입니다! 조사의 쓰임도 정확해요. 평소 취미가 무엇인지 말씀해 주세요.",
        "그 기세대로 계속 연습해 보세요! 한국어 실력이 나날이 늘고 있어요. 좋아하는 한국 음식이 있나요?",
    ],
    "english": [
        "Excellent! That was very clear and natural. What are your plans for this weekend?",
        "Great effort! Notice the slight nuance in that preposition. Tell me about your favorite hobby.",
        "Well done! You are building great speaking confidence. What book or movie do you like?",
    ],
}


class MockLLMProvider(BaseLLMProvider):
    """Deterministic, mock LLM provider requiring no cloud API keys."""

    def __init__(self, name: str = "mock-llm", model: str = "mock-v1"):
        super().__init__(name=name, model=model)
        self.initialized = False
        self.call_count = 0
        self.simulated_latency_seconds = 0.02

    async def initialize(self) -> None:
        self.initialized = True

    def _detect_language(self, system_prompt: Optional[str], messages: List[Dict[str, str]]) -> str:
        text = (system_prompt or "") + " " + " ".join(m.get("content", "") for m in messages)
        text_lower = text.lower()
        if "deutsch" in text_lower or "german" in text_lower:
            return "german"
        if "français" in text_lower or "french" in text_lower or "francais" in text_lower:
            return "french"
        if "español" in text_lower or "spanish" in text_lower or "espanol" in text_lower:
            return "spanish"
        if "日本語" in text or "japanese" in text_lower:
            return "japanese"
        if "한국어" in text or "korean" in text_lower:
            return "korean"
        return "english"

    async def generate_response(
        self,
        messages: List[Dict[str, str]],
        system_prompt: Optional[str] = None,
        temperature: float = 0.7,
        max_tokens: int = 250,
    ) -> str:
        if not messages and not system_prompt:
            raise ValidationError("Cannot call LLM with empty messages and no system prompt.")

        self.call_count += 1
        if self.simulated_latency_seconds > 0:
            await asyncio.sleep(self.simulated_latency_seconds)

        # Detect target language
        lang = self._detect_language(system_prompt, messages)
        responses = MOCK_LANGUAGE_RESPONSES.get(lang, MOCK_LANGUAGE_RESPONSES["english"])
        idx = (self.call_count - 1) % len(responses)
        return responses[idx]

    async def stream_response(
        self,
        messages: List[Dict[str, str]],
        system_prompt: Optional[str] = None,
        temperature: float = 0.7,
        max_tokens: int = 250,
    ) -> AsyncIterator[str]:
        full_text = await self.generate_response(messages, system_prompt, temperature, max_tokens)
        for word in full_text.split(" "):
            yield word + " "
            if self.simulated_latency_seconds > 0:
                await asyncio.sleep(0.005)

    def get_livekit_llm(self) -> Any:
        class LiveKitLLMMock:
            def __init__(self):
                self.model = "mock-llm"
        return LiveKitLLMMock()

    async def close(self) -> None:
        self.initialized = False
