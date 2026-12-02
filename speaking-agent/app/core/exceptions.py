"""
Domain exception hierarchy for ISML Speaking Agent.
Provides categorized error classes with operational metadata and retryability flags.
"""

from typing import Optional


class SpeakingAgentError(Exception):
    """Base exception for all Speaking Agent domain errors."""

    def __init__(self, message: str, details: Optional[dict] = None):
        super().__init__(message)
        self.message = message
        self.details = details or {}


class ConfigurationError(SpeakingAgentError):
    """Raised when environment variables or application configuration are invalid or missing."""
    pass


class ValidationError(SpeakingAgentError):
    """Raised when incoming participant metadata, tokens, or payloads fail schema validation."""
    pass


class SessionError(SpeakingAgentError):
    """Raised when a session lifecycle event (join, disconnect, timeout) encounters an error."""
    pass


class SessionNotFoundError(SessionError):
    """Raised when a requested speaking session does not exist or has expired."""
    pass


class SessionLimitExceededError(SessionError):
    """Raised when worker concurrent session capacity is reached."""
    pass


class SecurityError(SpeakingAgentError):
    """Base exception for security boundary failures."""
    pass


class AuthorizationError(SecurityError):
    """Raised when token or metadata validation fails backend authorization checks."""
    pass


class ProviderError(SpeakingAgentError):
    """Base class for third-party audio/AI provider failures."""

    def __init__(
        self,
        message: str,
        provider_name: str,
        provider_type: str,  # STT, LLM, TTS, VAD
        is_retryable: bool = False,
        status_code: Optional[int] = None,
        details: Optional[dict] = None,
    ):
        super().__init__(message, details)
        self.provider_name = provider_name
        self.provider_type = provider_type
        self.is_retryable = is_retryable
        self.status_code = status_code


class STTError(ProviderError):
    """Speech-to-Text provider failure."""
    def __init__(self, message: str, provider_name: str, is_retryable: bool = False, **kwargs):
        super().__init__(message, provider_name=provider_name, provider_type="STT", is_retryable=is_retryable, **kwargs)


class LLMError(ProviderError):
    """Large Language Model provider failure."""
    def __init__(self, message: str, provider_name: str, is_retryable: bool = False, **kwargs):
        super().__init__(message, provider_name=provider_name, provider_type="LLM", is_retryable=is_retryable, **kwargs)


class TTSError(ProviderError):
    """Text-to-Speech provider failure."""
    def __init__(self, message: str, provider_name: str, is_retryable: bool = False, **kwargs):
        super().__init__(message, provider_name=provider_name, provider_type="TTS", is_retryable=is_retryable, **kwargs)


class ProviderTimeoutError(ProviderError):
    """Raised when external provider call exceeds configured timeout threshold."""
    def __init__(self, message: str, provider_name: str, provider_type: str):
        super().__init__(
            message=message,
            provider_name=provider_name,
            provider_type=provider_type,
            is_retryable=True,
            status_code=408
        )


class ProviderRateLimitError(ProviderError):
    """Raised when third-party provider returns 429 quota/rate limit error."""
    def __init__(self, message: str, provider_name: str, provider_type: str, retry_after_seconds: Optional[float] = None):
        super().__init__(
            message=message,
            provider_name=provider_name,
            provider_type=provider_type,
            is_retryable=True,
            status_code=429,
            details={"retry_after_seconds": retry_after_seconds}
        )
        self.retry_after_seconds = retry_after_seconds

