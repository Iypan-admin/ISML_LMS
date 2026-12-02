"""
Unit tests for Google Gemini LLM Provider (GeminiLLMProvider).
Validates authentication enforcement, system/role formatting, error mapping (401/403 Auth,
429 RateLimit, 5xx Server, Timeout), response parsing, and asynchronous streaming.
"""

import pytest
import asyncio
from unittest.mock import AsyncMock, MagicMock, patch
from app.core.exceptions import (
    ConfigurationError,
    ValidationError,
    AuthorizationError,
    ProviderTimeoutError,
    ProviderRateLimitError,
    LLMError,
)
from app.providers.llm.gemini_provider import GeminiLLMProvider
from app.config.settings import Settings, LLMProviderType
from app.providers.factory import ProviderFactory


@pytest.mark.asyncio
async def test_gemini_missing_api_key_raises_configuration_error():
    """Verify GeminiLLMProvider raises ConfigurationError if API key is missing."""
    provider = GeminiLLMProvider(api_key=None)
    with pytest.raises(ConfigurationError) as exc_info:
        await provider.initialize()
    assert "Gemini API Key is required" in str(exc_info.value)


@pytest.mark.asyncio
async def test_gemini_empty_api_key_raises_configuration_error():
    """Verify GeminiLLMProvider raises ConfigurationError if API key is blank."""
    provider = GeminiLLMProvider(api_key="   ")
    with pytest.raises(ConfigurationError):
        await provider.initialize()


def test_gemini_prepare_contents_and_system():
    """Verify messages are correctly converted to Gemini Content format with role mapping."""
    provider = GeminiLLMProvider(api_key="dummy_gemini_key")
    messages = [
        {"role": "system", "content": "System directive A"},
        {"role": "user", "content": "Hello coach"},
        {"role": "assistant", "content": "Hello student"},
    ]

    contents, combined_sys = provider._prepare_contents_and_system(
        messages=messages,
        system_prompt="System directive B",
    )

    assert "System directive A" in combined_sys
    assert "System directive B" in combined_sys
    assert len(contents) == 2
    assert contents[0].role == "user"
    assert contents[0].parts[0].text == "Hello coach"
    # Assistant turn must be mapped to Gemini 'model' role
    assert contents[1].role == "model"
    assert contents[1].parts[0].text == "Hello student"


def test_gemini_prepare_contents_empty_raises_validation_error():
    """Verify calling Gemini with empty messages and no system prompt raises ValidationError."""
    provider = GeminiLLMProvider(api_key="dummy_gemini_key")
    with pytest.raises(ValidationError):
        provider._prepare_contents_and_system([], system_prompt=None)


@pytest.mark.asyncio
async def test_gemini_auth_error_mapping_401():
    """Verify that HTTP 401 from Gemini is mapped to AuthorizationError."""
    from google.genai import errors
    provider = GeminiLLMProvider(api_key="bad_gemini_key")
    provider._client = MagicMock()
    provider._client.aio = MagicMock()
    provider._client.aio.models = MagicMock()

    api_err = errors.APIError(code=401, response_json={"error": "API key not valid"})
    provider._client.aio.models.generate_content = AsyncMock(side_effect=api_err)

    with pytest.raises(AuthorizationError) as exc_info:
        await provider.generate_response([{"role": "user", "content": "Hi"}])
    assert "Gemini authentication failed (HTTP 401)" in str(exc_info.value)


@pytest.mark.asyncio
async def test_gemini_auth_error_mapping_403():
    """Verify that HTTP 403 Forbidden is mapped to AuthorizationError."""
    from google.genai import errors
    provider = GeminiLLMProvider(api_key="bad_gemini_key")
    provider._client = MagicMock()
    provider._client.aio = MagicMock()
    provider._client.aio.models = MagicMock()

    api_err = errors.APIError(code=403, response_json={"error": "Permission denied"})
    provider._client.aio.models.generate_content = AsyncMock(side_effect=api_err)

    with pytest.raises(AuthorizationError):
        await provider.generate_response([{"role": "user", "content": "Hi"}])


@pytest.mark.asyncio
async def test_gemini_rate_limit_error_mapping_429():
    """Verify that HTTP 429 Quota Exceeded is mapped to ProviderRateLimitError."""
    from google.genai import errors
    provider = GeminiLLMProvider(api_key="gemini_key", max_retries=0)
    provider._client = MagicMock()
    provider._client.aio = MagicMock()
    provider._client.aio.models = MagicMock()

    api_err = errors.APIError(code=429, response_json={"error": "Resource exhausted"})
    provider._client.aio.models.generate_content = AsyncMock(side_effect=api_err)

    with pytest.raises(ProviderRateLimitError) as exc_info:
        await provider.generate_response([{"role": "user", "content": "Hi"}])
    assert "rate limit exceeded" in str(exc_info.value)


@pytest.mark.asyncio
async def test_gemini_server_error_mapping_500():
    """Verify that HTTP 500 is mapped to retryable LLMError."""
    from google.genai import errors
    provider = GeminiLLMProvider(api_key="gemini_key", max_retries=0)
    provider._client = MagicMock()
    provider._client.aio = MagicMock()
    provider._client.aio.models = MagicMock()

    api_err = errors.APIError(code=500, response_json={"error": "Internal server error"})
    provider._client.aio.models.generate_content = AsyncMock(side_effect=api_err)

    with pytest.raises(LLMError) as exc_info:
        await provider.generate_response([{"role": "user", "content": "Hi"}])
    assert exc_info.value.is_retryable is True
    assert exc_info.value.status_code == 500


@pytest.mark.asyncio
async def test_gemini_timeout_error_mapping():
    """Verify that timeout during request is mapped to ProviderTimeoutError."""
    provider = GeminiLLMProvider(api_key="gemini_key", timeout_seconds=0.01, max_retries=0)
    provider._client = MagicMock()
    provider._client.aio = MagicMock()
    provider._client.aio.models = MagicMock()

    async def slow_call(*args, **kwargs):
        await asyncio.sleep(0.1)

    provider._client.aio.models.generate_content = slow_call

    with pytest.raises(ProviderTimeoutError) as exc_info:
        await provider.generate_response([{"role": "user", "content": "Hi"}])
    assert "request timed out" in str(exc_info.value)


@pytest.mark.asyncio
async def test_gemini_successful_generation():
    """Verify successful content generation parses response.text correctly."""
    provider = GeminiLLMProvider(api_key="valid_key")
    provider._client = MagicMock()
    provider._client.aio = MagicMock()
    provider._client.aio.models = MagicMock()

    mock_resp = MagicMock()
    mock_resp.text = "Guten Tag! Wie kann ich dir heute beim Deutschlernen helfen?"
    provider._client.aio.models.generate_content = AsyncMock(return_value=mock_resp)

    text = await provider.generate_response(
        messages=[{"role": "user", "content": "Hallo"}],
        system_prompt="Du bist ein Deutschlehrer.",
    )

    assert "Guten Tag" in text
    assert "Deutschlernen" in text


@pytest.mark.asyncio
async def test_gemini_streaming_yields_chunks():
    """Verify async streaming yields chunks iteratively."""
    provider = GeminiLLMProvider(api_key="valid_key")
    provider._client = MagicMock()
    provider._client.aio = MagicMock()
    provider._client.aio.models = MagicMock()

    class MockChunk:
        def __init__(self, text):
            self.text = text

    async def mock_stream_gen():
        for word in ["Bonjour ", "comment ", "allez-vous ?"]:
            yield MockChunk(word)

    provider._client.aio.models.generate_content_stream = AsyncMock(return_value=mock_stream_gen())

    chunks = []
    async for chunk in provider.stream_response(
        messages=[{"role": "user", "content": "Bonjour"}],
        system_prompt="Tu es un coach de français.",
    ):
        chunks.append(chunk)

    assert len(chunks) == 3
    assert "".join(chunks) == "Bonjour comment allez-vous ?"


def test_provider_factory_creates_gemini():
    """Verify ProviderFactory creates GeminiLLMProvider when configured."""
    settings = Settings(
        LLM_PROVIDER=LLMProviderType.GEMINI,
        GEMINI_API_KEY="test_gemini_secret",
        GEMINI_MODEL="gemini-2.5-flash",
    )
    llm = ProviderFactory.create_llm_provider(settings)
    assert isinstance(llm, GeminiLLMProvider)
    assert llm.model == "gemini-2.5-flash"
    assert llm.api_key == "test_gemini_secret"

