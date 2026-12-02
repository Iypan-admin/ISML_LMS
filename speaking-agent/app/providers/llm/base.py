"""
Abstract Base Class for Large Language Model (LLM) Providers.
Enables pluggable switching between OpenAI, Gemini, Anthropic, and Mock engines.
"""

from abc import ABC, abstractmethod
from typing import Optional, List, Dict, Any, AsyncIterator


class BaseLLMProvider(ABC):
    """Abstract interface for LLM conversation completion and streaming."""

    def __init__(self, name: str, model: str = "default-model"):
        self.name = name
        self.model = model

    @abstractmethod
    async def initialize(self) -> None:
        """Initialize clients or network connections."""
        pass

    @abstractmethod
    async def generate_response(
        self,
        messages: List[Dict[str, str]],
        system_prompt: Optional[str] = None,
        temperature: float = 0.7,
        max_tokens: int = 250,
    ) -> str:
        """Generate a complete text response given conversation messages."""
        pass

    @abstractmethod
    async def stream_response(
        self,
        messages: List[Dict[str, str]],
        system_prompt: Optional[str] = None,
        temperature: float = 0.7,
        max_tokens: int = 250,
    ) -> AsyncIterator[str]:
        """Stream response chunks asynchronously."""
        pass

    @abstractmethod
    def get_livekit_llm(self) -> Any:
        """Returns the native livekit-compatible LLM plugin instance if available."""
        pass

    @abstractmethod
    async def close(self) -> None:
        """Gracefully release client resources."""
        pass

