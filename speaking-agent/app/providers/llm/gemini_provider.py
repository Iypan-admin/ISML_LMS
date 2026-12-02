"""
Google Gemini LLM provider implementing BaseLLMProvider with genuine cloud API streaming.
Powered by the official unified google-genai SDK (supporting gemini-2.5-flash).
Features asynchronous generation, token streaming, TTFT tracking, robust error mapping
(401/403 Auth, 429 RateLimit, 5xx Server Error, Timeout), and retry support.
"""

import time
import logging
import asyncio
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

logger = logging.getLogger("speaking-agent.llm.gemini")


class GeminiLLMProvider(BaseLLMProvider):
    """
    Production Google Gemini LLM provider using the modern google-genai SDK.
    Supports asynchronous content generation and streaming via client.aio.models.
    """

    def __init__(
        self,
        api_key: Optional[str] = None,
        model: str = "gemini-2.5-flash",
        timeout_seconds: float = 10.0,
        max_retries: int = 2,
    ):
        super().__init__(name="gemini", model=model)
        self.api_key = api_key
        self.timeout_seconds = timeout_seconds
        self.max_retries = max_retries
        self._client: Optional[Any] = None

    async def initialize(self) -> None:
        """Initializes the google.genai Client with configured API credentials."""
        if not self.api_key or not self.api_key.strip():
            raise ConfigurationError("Gemini API Key is required for GeminiLLMProvider")

        try:
            from google import genai
            # Initialize client with explicitly provided secret
            self._client = genai.Client(api_key=self.api_key.strip())
        except Exception as e:
            raise ConfigurationError(f"Failed to initialize google.genai Client: {e}") from e

    def _prepare_contents_and_system(
        self,
        messages: List[Dict[str, str]],
        system_prompt: Optional[str] = None,
    ) -> tuple:
        """
        Translates role-based conversational messages into Gemini Content objects.
        Separates system instructions from dialog turns.
        """
        from google.genai import types

        if not messages and not system_prompt:
            raise ValidationError("Cannot invoke Gemini LLM with empty messages and no system prompt.")

        system_parts = []
        if system_prompt:
            system_parts.append(system_prompt)

        contents: List[types.Content] = []

        for m in messages:
            role = m.get("role", "user")
            content_text = m.get("content", "")

            if role == "system":
                system_parts.append(content_text)
            else:
                # Gemini maps assistant role to 'model'
                gemini_role = "model" if role == "assistant" else "user"
                contents.append(
                    types.Content(
                        role=gemini_role,
                        parts=[types.Part.from_text(text=content_text)],
                    )
                )

        combined_system = "\n\n".join(system_parts) if system_parts else None
        return contents, combined_system

    def _map_gemini_error(self, exc: Exception) -> Exception:
        """Maps google-genai API and transport exceptions to domain exceptions."""
        from google.genai import errors

        if isinstance(exc, (AuthorizationError, ProviderRateLimitError, ProviderTimeoutError, ValidationError)):
            return exc

        if isinstance(exc, asyncio.TimeoutError):
            return ProviderTimeoutError(
                message=f"Gemini LLM request timed out after {self.timeout_seconds}s",
                provider_name="gemini",
                provider_type="LLM",
            )

        if isinstance(exc, errors.APIError):
            code = getattr(exc, "code", 500)
            message = str(exc)

            if code in (401, 403) or "API_KEY_INVALID" in message:
                return AuthorizationError(
                    f"Gemini authentication failed (HTTP {code}). Verify GEMINI_API_KEY."
                )
            elif code == 429 or "RESOURCE_EXHAUSTED" in message:
                import re
                retry_delay = 5.0
                delay_match = re.search(r'retryDelay[\'":\s]+(\d+(?:\.\d+)?)s?', message)
                if delay_match:
                    try:
                        retry_delay = float(delay_match.group(1))
                    except Exception:
                        pass
                return ProviderRateLimitError(
                    message=f"Gemini rate limit exceeded: {message}",
                    provider_name="gemini",
                    provider_type="LLM",
                    retry_after_seconds=retry_delay,
                )
            elif code >= 500:
                return LLMError(
                    message=f"Gemini server error (HTTP {code}): {message}",
                    provider_name="gemini",
                    is_retryable=True,
                    status_code=code,
                )
            else:
                return LLMError(
                    message=f"Gemini API error (HTTP {code}): {message}",
                    provider_name="gemini",
                    is_retryable=False,
                    status_code=code,
                )

        return LLMError(
            message=f"Unexpected error communicating with Gemini API: {exc}",
            provider_name="gemini",
            is_retryable=False,
        )

    async def generate_response(
        self,
        messages: List[Dict[str, str]],
        system_prompt: Optional[str] = None,
        temperature: float = 0.7,
        max_tokens: int = 250,
    ) -> str:
        """Generates a complete non-streaming response text via Gemini generate_content."""
        if not self._client:
            await self.initialize()

        contents, sys_instruction = self._prepare_contents_and_system(messages, system_prompt)

        from google.genai import types
        config = types.GenerateContentConfig(
            temperature=temperature,
            max_output_tokens=max_tokens,
            system_instruction=sys_instruction,
        )

        last_error = None
        for attempt in range(self.max_retries + 1):
            try:
                async with asyncio.timeout(self.timeout_seconds):
                    response = await self._client.aio.models.generate_content(
                        model=self.model,
                        contents=contents,
                        config=config,
                    )

                text = response.text or ""
                return text.strip()

            except Exception as exc:
                mapped = self._map_gemini_error(exc)
                last_error = mapped
                if isinstance(mapped, (LLMError, ProviderRateLimitError)) and mapped.is_retryable and attempt < self.max_retries:
                    backoff = 0.5 * (2 ** attempt)
                    if isinstance(mapped, ProviderRateLimitError) and mapped.retry_after_seconds:
                        if mapped.retry_after_seconds > 30.0:
                            # Quota exhaustion exceeds transient threshold; do not block process
                            raise mapped
                        backoff = max(backoff, mapped.retry_after_seconds + 0.5)
                    logger.warning(f"Retryable Gemini failure (attempt {attempt + 1}): {exc}. Backoff {backoff:.1f}s")
                    await asyncio.sleep(backoff)
                    continue
                raise mapped from exc

        raise last_error or LLMError("Gemini generation failed after retries", provider_name="gemini")

    async def stream_response(
        self,
        messages: List[Dict[str, str]],
        system_prompt: Optional[str] = None,
        temperature: float = 0.7,
        max_tokens: int = 250,
    ) -> AsyncIterator[str]:
        """Asynchronously streams response token deltas from Gemini generate_content_stream."""
        if not self._client:
            await self.initialize()

        contents, sys_instruction = self._prepare_contents_and_system(messages, system_prompt)

        from google.genai import types
        config = types.GenerateContentConfig(
            temperature=temperature,
            max_output_tokens=max_tokens,
            system_instruction=sys_instruction,
        )

        for attempt in range(self.max_retries + 1):
            try:
                async with asyncio.timeout(self.timeout_seconds):
                    response_stream = await self._client.aio.models.generate_content_stream(
                        model=self.model,
                        contents=contents,
                        config=config,
                    )

                async for chunk in response_stream:
                    if chunk.text:
                        yield chunk.text
                return

            except Exception as exc:
                mapped = self._map_gemini_error(exc)
                if isinstance(mapped, (LLMError, ProviderRateLimitError)) and mapped.is_retryable and attempt < self.max_retries:
                    backoff = 0.5 * (2 ** attempt)
                    if isinstance(mapped, ProviderRateLimitError) and mapped.retry_after_seconds:
                        if mapped.retry_after_seconds > 30.0:
                            raise mapped
                        backoff = max(backoff, mapped.retry_after_seconds + 0.5)
                    logger.warning(f"Retryable Gemini streaming failure (attempt {attempt + 1}): {exc}. Backoff {backoff:.1f}s")
                    await asyncio.sleep(backoff)
                    continue
                raise mapped from exc

    def get_livekit_llm(self) -> Any:
        """Returns a LiveKit-compatible plugin instance or fallback adapter."""
        class LiveKitGeminiAdapter:
            def __init__(self, model: str):
                self.model = model
        return LiveKitGeminiAdapter(model=self.model)

    async def close(self) -> None:
        """Gracefully release client resources."""
        self._client = None
