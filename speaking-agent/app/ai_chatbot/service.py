"""
AI Chatbot Service connecting guardrails, prompt chunking, and the existing
GeminiLLMProvider configuration in speaking-agent.
"""

import logging
from typing import Optional, Dict, Any, List
from pydantic import BaseModel, Field

from app.config.settings import Settings, get_settings
from app.core.exceptions import (
    ConfigurationError,
    AuthorizationError,
    ProviderRateLimitError,
    ProviderTimeoutError,
    LLMError,
)
from app.providers.llm.gemini_provider import GeminiLLMProvider
from app.ai_chatbot.guardrails import evaluate_guardrails, GuardrailCategory
from app.ai_chatbot.prompt_engine import PromptChunk, chunk_prompt, build_master_prompts

logger = logging.getLogger("speaking-agent.ai_chatbot")


class ChatbotAskRequest(BaseModel):
    """Incoming student question payload for /api/ai-chatbot/ask."""

    prompt: str = Field(..., min_length=1, max_length=2000, description="Student language-learning question")
    language: Optional[str] = Field(default=None, description="Optional target language hint (fr, de, ja, ko, es, en)")
    cefr_level: Optional[str] = Field(default=None, description="Optional proficiency level hint (A1-C2, N5-N1, TOPIK 1-6)")
    is_after_hours: Optional[bool] = Field(default=None, description="Optional after-hours self-study indicator")


class ChatbotAskResponse(BaseModel):
    """Structured response returned by the AI Chatbot."""

    answer: str
    blocked: bool = False
    guardrail_category: str = GuardrailCategory.ALLOWED.value
    chunk: Optional[PromptChunk] = None
    model: Optional[str] = None


class ChatbotServiceError(Exception):
    """Domain error raised by AIChatbotService with HTTP-friendly status code."""

    def __init__(self, message: str, status_code: int = 503):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def ensure_structured_output(raw_text: str) -> str:
    """
    Ensures the Gemini response follows the 3-part ISML tutoring structure:
    1. Clear Explanation
    2. Real Examples
    3. Quick Tip / Common Mistake
    """
    text = (raw_text or "").strip()
    if not text:
        return (
            "### Clear Explanation\n"
            "I couldn't generate an explanation right now. Please try rephrasing your language question.\n\n"
            "### Real Examples\n"
            "- Please share a specific word, phrase, or grammar point you'd like examples for.\n\n"
            "### Quick Tip / Common Mistake\n"
            "Including your target language and level (e.g., French B1) helps me give sharper examples."
        )

    lower = text.lower()
    has_explanation = "clear explanation" in lower
    has_examples = "real examples" in lower
    has_tip = "quick tip" in lower or "common mistake" in lower

    if has_explanation and has_examples and has_tip:
        return text

    sections: List[str] = []
    if not has_explanation:
        sections.append(f"### Clear Explanation\n{text}")
    else:
        sections.append(text)

    if not has_examples:
        sections.append(
            "### Real Examples\n"
            "- Practice using this structure in a short daily sentence with its English translation."
        )
    if not has_tip:
        sections.append(
            "### Quick Tip / Common Mistake\n"
            "Double-check verb agreement, particles, or register (formal vs. informal) when using this in context."
        )

    return "\n\n".join(sections)


class AIChatbotService:
    """Orchestrates guardrails, prompt chunking, and Gemini generation."""

    def __init__(
        self,
        settings: Optional[Settings] = None,
        llm_provider: Optional[GeminiLLMProvider] = None,
    ):
        self.settings = settings or get_settings()
        self._llm_provider = llm_provider

    def _get_llm_provider(self) -> GeminiLLMProvider:
        """Lazily instantiates GeminiLLMProvider using speaking-agent Settings."""
        if self._llm_provider is not None:
            return self._llm_provider

        api_key = (
            self.settings.GEMINI_API_KEY.get_secret_value()
            if self.settings.GEMINI_API_KEY
            else None
        )
        if not api_key or not api_key.strip():
            raise ConfigurationError(
                "GEMINI_API_KEY is not configured in speaking-agent settings/.env."
            )

        self._llm_provider = GeminiLLMProvider(
            api_key=api_key,
            model=self.settings.GEMINI_MODEL,
            timeout_seconds=self.settings.PROVIDER_TIMEOUT_SECONDS,
        )
        return self._llm_provider

    def get_health(self) -> Dict[str, Any]:
        """Returns health and configuration readiness for the AI chatbot module."""
        has_key = bool(
            self.settings.GEMINI_API_KEY
            and self.settings.GEMINI_API_KEY.get_secret_value().strip()
        )
        return {
            "status": "healthy" if has_key else "degraded",
            "module": "ai_chatbot",
            "gemini_configured": has_key,
            "model": self.settings.GEMINI_MODEL,
            "supported_languages": ["french", "german", "japanese", "korean", "spanish", "english"],
        }

    async def ask(self, request: ChatbotAskRequest) -> ChatbotAskResponse:
        """
        Processes a student's language-learning question through guardrails,
        prompt chunking, and Gemini.
        """
        guardrail = evaluate_guardrails(
            raw_prompt=request.prompt,
            target_language=request.language,
        )

        if not guardrail.allowed:
            logger.info(
                "AI Chatbot guardrail blocked request: category=%s reason=%s",
                guardrail.category.value,
                guardrail.reason,
            )
            return ChatbotAskResponse(
                answer=guardrail.refusal_message or "Request blocked by language-learning guardrails.",
                blocked=True,
                guardrail_category=guardrail.category.value,
                chunk=None,
                model=None,
            )

        chunk = chunk_prompt(
            sanitized_prompt=guardrail.sanitized_prompt,
            target_language=request.language,
            cefr_level=request.cefr_level,
            is_after_hours=request.is_after_hours,
        )
        system_prompt, user_prompt = build_master_prompts(
            sanitized_prompt=guardrail.sanitized_prompt,
            chunk=chunk,
        )

        try:
            provider = self._get_llm_provider()
            raw_answer = await provider.generate_response(
                messages=[{"role": "user", "content": user_prompt}],
                system_prompt=system_prompt,
                temperature=0.4,
                max_tokens=700,
            )
        except ConfigurationError as exc:
            logger.error("AI Chatbot configuration error: %s", exc)
            raise ChatbotServiceError(
                "AI Chatbot is temporarily unavailable: Gemini API key is not configured.",
                status_code=503,
            ) from exc
        except AuthorizationError as exc:
            logger.error("AI Chatbot Gemini authorization error: %s", exc)
            raise ChatbotServiceError(
                "AI Chatbot authentication failed with Gemini provider.",
                status_code=503,
            ) from exc
        except ProviderRateLimitError as exc:
            logger.warning("AI Chatbot Gemini rate limit: %s", exc)
            raise ChatbotServiceError(
                "AI Tutor is experiencing high demand. Please try again in a few seconds.",
                status_code=429,
            ) from exc
        except ProviderTimeoutError as exc:
            logger.warning("AI Chatbot Gemini timeout: %s", exc)
            raise ChatbotServiceError(
                "AI Tutor timed out while generating a response. Please try again.",
                status_code=504,
            ) from exc
        except LLMError as exc:
            logger.error("AI Chatbot Gemini LLM error: %s", exc)
            raise ChatbotServiceError(
                "AI Tutor encountered an upstream model error. Please try again.",
                status_code=502,
            ) from exc
        except Exception as exc:
            logger.exception("Unexpected AI Chatbot failure: %s", exc)
            raise ChatbotServiceError(
                "An unexpected error occurred while processing your language question.",
                status_code=500,
            ) from exc

        structured_answer = ensure_structured_output(raw_answer)
        return ChatbotAskResponse(
            answer=structured_answer,
            blocked=False,
            guardrail_category=GuardrailCategory.ALLOWED.value,
            chunk=chunk,
            model=provider.model,
        )
