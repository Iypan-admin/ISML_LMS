"""
FastAPI APIRouter for the ISML AI Language-Learning Chatbot.
Mounted into the existing speaking-agent FastAPI application in app/main.py.
"""

from typing import Dict, Any
from fastapi import APIRouter, Depends, HTTPException

from app.ai_chatbot.service import (
    AIChatbotService,
    ChatbotAskRequest,
    ChatbotAskResponse,
    ChatbotServiceError,
)

router = APIRouter(prefix="/api/ai-chatbot", tags=["ai-chatbot"])

_default_service: AIChatbotService | None = None


def get_chatbot_service() -> AIChatbotService:
    """Dependency provider returning the shared AIChatbotService instance."""
    global _default_service
    if _default_service is None:
        _default_service = AIChatbotService()
    return _default_service


@router.get("/health")
async def health_check(
    service: AIChatbotService = Depends(get_chatbot_service),
) -> Dict[str, Any]:
    """Operational health and Gemini readiness endpoint for the AI Chatbot."""
    return service.get_health()


@router.post("/ask", response_model=ChatbotAskResponse)
async def ask_chatbot(
    payload: ChatbotAskRequest,
    service: AIChatbotService = Depends(get_chatbot_service),
) -> ChatbotAskResponse:
    """Answers a student's language-learning question with guardrails and structured coaching."""
    try:
        return await service.ask(payload)
    except ChatbotServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
