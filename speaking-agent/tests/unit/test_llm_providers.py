"""
Unit tests for LLM Providers: OpenAILLMProvider and MockLLMProvider.
Validates credentials enforcement, error mapping (401 Auth, 429 RateLimit, 408 Timeout),
message formatting, multilingual mock responses, and asynchronous streaming.
"""

import pytest
from unittest.mock import AsyncMock, MagicMock, patch
from app.core.exceptions import (
    ConfigurationError,
    ValidationError,
    AuthorizationError,
    ProviderTimeoutError,
    ProviderRateLimitError,
    LLMError,
)
from app.providers.llm.openai_provider import OpenAILLMProvider
from app.providers.llm.mock_provider import MockLLMProvider


@pytest.mark.asyncio
async def test_openai_missing_api_key_raises_configuration_error():
    """Verify that OpenAILLMProvider cannot initialize without an API key."""
    provider = OpenAILLMProvider(api_key=None)
    with pytest.raises(ConfigurationError) as exc_info:
        await provider.initialize()
    assert "OpenAI API Key is required" in str(exc_info.value)


@pytest.mark.asyncio
async def test_openai_empty_api_key_raises_configuration_error():
    """Verify that an empty string API key is rejected."""
    provider = OpenAILLMProvider(api_key="   ")
    with pytest.raises(ConfigurationError):
        await provider.initialize()


def test_openai_format_messages_prepends_system_prompt():
    """Verify message formatting prepends system prompt if not present."""
    provider = OpenAILLMProvider(api_key="sk-test")
    raw_messages = [{"role": "user", "content": "Hello"}]
    formatted = provider._format_messages(raw_messages, system_prompt="You are a coach")

    assert len(formatted) == 2
    assert formatted[0]["role"] == "system"
    assert formatted[0]["content"] == "You are a coach"
    assert formatted[1]["role"] == "user"
    assert formatted[1]["content"] == "Hello"


def test_openai_format_messages_empty_raises_validation_error():
    """Verify calling LLM with empty messages and no system prompt raises ValidationError."""
    provider = OpenAILLMProvider(api_key="sk-test")
    with pytest.raises(ValidationError):
        provider._format_messages([], system_prompt=None)


@pytest.mark.asyncio
async def test_openai_auth_error_mapping():
    """Verify that openai.AuthenticationError is mapped cleanly to AuthorizationError."""
    import openai
    provider = OpenAILLMProvider(api_key="sk-invalid-key")
    provider._client = MagicMock()
    provider._client.chat = MagicMock()
    provider._client.chat.completions = MagicMock()

    # Mock AuthenticationError
    mock_resp = MagicMock()
    mock_resp.status_code = 401
    mock_resp.headers = {}
    auth_err = openai.AuthenticationError(
        message="Incorrect API key provided",
        response=mock_resp,
        body=None,
    )
    provider._client.chat.completions.create = AsyncMock(side_effect=auth_err)

    with pytest.raises(AuthorizationError) as exc_info:
        await provider.generate_response([{"role": "user", "content": "Hi"}])
    assert "OpenAI authentication failed" in str(exc_info.value)


@pytest.mark.asyncio
async def test_openai_rate_limit_error_mapping():
    """Verify that openai.RateLimitError is mapped to ProviderRateLimitError."""
    import openai
    provider = OpenAILLMProvider(api_key="sk-test")
    provider._client = MagicMock()
    mock_resp = MagicMock()
    mock_resp.status_code = 429
    mock_resp.headers = {}
    rate_err = openai.RateLimitError(
        message="Rate limit reached",
        response=mock_resp,
        body=None,
    )
    provider._client.chat.completions.create = AsyncMock(side_effect=rate_err)

    with pytest.raises(ProviderRateLimitError):
        await provider.generate_response([{"role": "user", "content": "Hi"}])


@pytest.mark.asyncio
async def test_openai_timeout_error_mapping():
    """Verify that openai.APITimeoutError is mapped to ProviderTimeoutError."""
    import openai
    provider = OpenAILLMProvider(api_key="sk-test", timeout_seconds=5.0)
    provider._client = MagicMock()
    timeout_err = openai.APITimeoutError(request=MagicMock())
    provider._client.chat.completions.create = AsyncMock(side_effect=timeout_err)

    with pytest.raises(ProviderTimeoutError) as exc_info:
        await provider.generate_response([{"role": "user", "content": "Hi"}])
    assert "timed out after 5.0s" in str(exc_info.value)


@pytest.mark.asyncio
async def test_mock_llm_multilingual_responses():
    """Verify MockLLMProvider returns language-tailored responses for all 5 languages."""
    provider = MockLLMProvider()
    await provider.initialize()

    # 1. German
    de_resp = await provider.generate_response(
        messages=[{"role": "user", "content": "Ich lerne Deutsch"}],
        system_prompt="Du bist ein Deutschlehrer.",
    )
    assert any(w in de_resp for w in ["Deutsch", "Satz", "Wochenende", "Hobbys", "Stadt"])

    # 2. French
    fr_resp = await provider.generate_response(
        messages=[{"role": "user", "content": "Je parle français"}],
        system_prompt="Tu es un professeur de français.",
    )
    assert any(w in fr_resp for w in ["bien", "prononciation", "phrase", "week-end", "française"])

    # 3. Spanish
    es_resp = await provider.generate_response(
        messages=[{"role": "user", "content": "Quiero hablar español"}],
        system_prompt="Eres un profesor de español.",
    )
    assert any(w in es_resp for w in ["español", "natural", "verbo", "aficiones", "ciudad"])

    # 4. Japanese
    ja_resp = await provider.generate_response(
        messages=[{"role": "user", "content": "日本語を勉強しています"}],
        system_prompt="あなたは日本語の先生です。",
    )
    assert any(w in ja_resp for w in ["日本語", "発音", "上手に", "食べ物", "会話"])

    # 5. English
    en_resp = await provider.generate_response(
        messages=[{"role": "user", "content": "I want to practice English"}],
        system_prompt="You are an English coach.",
    )
    assert any(w in en_resp for w in ["clear", "preposition", "fluency", "confidence", "movie"])

    await provider.close()


@pytest.mark.asyncio
async def test_mock_llm_streaming():
    """Verify MockLLMProvider streams tokens asynchronously."""
    provider = MockLLMProvider()
    await provider.initialize()

    chunks = []
    async for chunk in provider.stream_response(
        messages=[{"role": "user", "content": "Hello"}],
        system_prompt="You are an English coach.",
    ):
        chunks.append(chunk)

    assert len(chunks) > 3
    full_text = "".join(chunks).strip()
    assert len(full_text) > 10

    await provider.close()

