"""
ISML AI Chatbot Module.
Provides domain-restricted language-learning assistance powered by Gemini
with prompt-injection defenses, structured prompt chunking, and FastAPI routes.
"""

from app.ai_chatbot.router import router

__all__ = ["router"]
