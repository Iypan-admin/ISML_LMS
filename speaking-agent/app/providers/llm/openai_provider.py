"""
OpenAI LLM provider implementing BaseLLMProvider with genuine cloud API streaming and LiveKit integration.
Supports both non-streaming and asynchronous streaming token generation,
with comprehensive error mapping for timeouts, rate limits, and authentication.
"""

import logging
from typing import Optional, List, Dict, Any, AsyncIterator
from app.core.exceptions import (
    LLMError,
    ConfigurationError,
    ProviderTimeoutError,
    ProviderRateLimitError,
    AuthorizationError,
    ValidationError,
)
from app.providers.llm.base import BaseLLMProvider

logger = logging.getLogger("speaking-agent.llm.openai")


class OpenAILLMProvider(BaseLLMProvider):
    """
    Production OpenAI LLM provider supporting genuine streaming and completion
    via AsyncOpenAI and LiveKit OpenAI plugin.
    """

    def __init__(
        self,
        api_key: Optional[str] = None,
        model: str = "gpt-4o-mini",
        base_url: Optional[str] = None,
        timeout_seconds: float = 10.0,
        max_retries: int = 2,
    ):
        super().__init__(name="openai", model=model)
        self.api_key = api_key
        self.base_url = base_url
        self.timeout_seconds = timeout_seconds
        self.max_retries = max_retries
        self._client: Optional[Any] = None
        self._livekit_instance: Optional[Any] = None

    async def initialize(self) -> None:
        """Initializes AsyncOpenAI client and validates credentials."""
        if not self.api_key or not self.api_key.strip():
            raise ConfigurationError("OpenAI API Key is required for OpenAILLMProvider")

        try:
            from openai import AsyncOpenAI
            self._client = AsyncOpenAI(
                api_key=self.api_key.strip(),
                base_url=self.base_url,
                timeout=self.timeout_seconds,
                max_retries=self.max_retries,
            )
        except Exception as e:
            raise ConfigurationError(f"Failed to initialize AsyncOpenAI client: {e}") from e

        try:
            from livekit.plugins import openai as lk_openai
            self._livekit_instance = lk_openai.LLM(
                api_key=self.api_key.strip(),
                model=self.model,
            )
        except Exception as e:
            logger.debug(f"LiveKit OpenAI plugin deferred: {e}")

    def _format_messages(
        self,
        messages: List[Dict[str, str]],
        system_prompt: Optional[str] = None,
    ) -> List[Dict[str, str]]:
        """Formats and validates the messages list for OpenAI completion."""
        if not messages and not system_prompt:
            raise ValidationError("Cannot call LLM with empty messages and no system prompt.")

        formatted: List[Dict[str, str]] = []
        has_system = any(m.get("role") == "system" for m in messages)

        if system_prompt and not has_system:
            formatted.append({"role": "system", "content": system_prompt})

        for m in messages:
            role = m.get("role", "user")
            content = m.get("content", "")
            formatted.append({"role": role, "content": content})

        return formatted

    async def generate_response(
        self,
        messages: List[Dict[str, str]],
        system_prompt: Optional[str] = None,
        temperature: float = 0.7,
        max_tokens: int = 250,
    ) -> str:
        """Generates a complete response text using OpenAI Chat Completions API."""
        if not self._client:
            await self.initialize()

        payload_messages = self._format_messages(messages, system_prompt)

        try:
            from openai import (
                AuthenticationError,
                RateLimitError,
                APITimeoutError,
                APIConnectionError,
                APIError,
            )

            response = await self._client.chat.completions.create(
                model=self.model,
                messages=payload_messages,
                temperature=temperature,
                max_tokens=max_tokens,
                stream=False,
            )

            choices = response.choices
            if not choices:
                return ""
            return choices[0].message.content or ""

        except AuthenticationError as exc:
            raise AuthorizationError(
                f"OpenAI authentication failed: {exc}. Verify OPENAI_API_KEY."
            ) from exc
        except RateLimitError as exc:
            raise ProviderRateLimitError(
                message=f"OpenAI rate limit exceeded: {exc}",
                provider_name="openai",
                provider_type="LLM",
            ) from exc
        except APITimeoutError as exc:
            raise ProviderTimeoutError(
                message=f"OpenAI completion timed out after {self.timeout_seconds}s",
                provider_name="openai",
                provider_type="LLM",
            ) from exc
        except APIConnectionError as exc:
            raise LLMError(
                message=f"OpenAI connection error: {exc}",
                provider_name="openai",
                is_retryable=True,
            ) from exc
        except APIError as exc:
            raise LLMError(
                message=f"OpenAI API error ({getattr(exc, 'code', 'unknown')}): {exc.message}",
                provider_name="openai",
                is_retryable=False,
                status_code=getattr(exc, "status_code", None),
            ) from exc
        except Exception as exc:
            if isinstance(exc, (AuthorizationError, ProviderRateLimitError, ProviderTimeoutError, LLMError)):
                raise exc
            raise LLMError(
                message=f"Unexpected error calling OpenAI: {exc}",
                provider_name="openai",
                is_retryable=False,
            ) from exc

    async def stream_response(
        self,
        messages: List[Dict[str, str]],
        system_prompt: Optional[str] = None,
        temperature: float = 0.7,
        max_tokens: int = 250,
    ) -> AsyncIterator[str]:
        """Asynchronously streams response token deltas from OpenAI API."""
        if not self._client:
            await self.initialize()

        payload_messages = self._format_messages(messages, system_prompt)

        try:
            from openai import (
                AuthenticationError,
                RateLimitError,
                APITimeoutError,
                APIConnectionError,
                APIError,
            )

            stream = await self._client.chat.completions.create(
                model=self.model,
                messages=payload_messages,
                temperature=temperature,
                max_tokens=max_tokens,
                stream=True,
            )

            async for chunk in stream:
                if chunk.choices and chunk.choices[0].delta:
                    delta = chunk.choices[0].delta.content
                    if delta:
                        yield delta

        except AuthenticationError as exc:
            raise AuthorizationError(
                f"OpenAI authentication failed during stream: {exc}"
            ) from exc
        except RateLimitError as exc:
            raise ProviderRateLimitError(
                message=f"OpenAI rate limit exceeded during stream: {exc}",
                provider_name="openai",
                provider_type="LLM",
            ) from exc
        except APITimeoutError as exc:
            raise ProviderTimeoutError(
                message=f"OpenAI streaming timed out after {self.timeout_seconds}s",
                provider_name="openai",
                provider_type="LLM",
            ) from exc
        except APIConnectionError as exc:
            raise LLMError(
                message=f"OpenAI streaming connection error: {exc}",
                provider_name="openai",
                is_retryable=True,
            ) from exc
        except APIError as exc:
            raise LLMError(
                message=f"OpenAI streaming API error: {exc}",
                provider_name="openai",
                status_code=getattr(exc, "status_code", None),
            ) from exc
        except Exception as exc:
            if isinstance(exc, (AuthorizationError, ProviderRateLimitError, ProviderTimeoutError, LLMError)):
                raise exc
            raise LLMError(
                message=f"Unexpected error streaming OpenAI: {exc}",
                provider_name="openai",
            ) from exc

    def get_livekit_llm(self) -> Any:
        if not self._livekit_instance:
            from livekit.plugins import openai as lk_openai
            self._livekit_instance = lk_openai.LLM(
                api_key=self.api_key.strip() if self.api_key else "",
                model=self.model,
            )
        return self._livekit_instance

    async def close(self) -> None:
        if self._client:
            await self._client.close()
            self._client = None
        self._livekit_instance = None
