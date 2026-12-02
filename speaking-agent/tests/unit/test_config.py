"""
Unit tests for Settings validation and security constraints.
"""

import pytest
from pydantic import ValidationError, SecretStr
from app.config.settings import Settings, AppEnvironment, get_settings


def test_settings_default_values(mock_settings: Settings):
    """Verify settings defaults and environment parsing."""
    assert mock_settings.ENVIRONMENT == AppEnvironment.TEST
    assert mock_settings.DEBUG is True
    assert mock_settings.MAX_CONCURRENT_SESSIONS == 5
    assert mock_settings.SESSION_TIMEOUT_SECONDS == 60


def test_invalid_livekit_url():
    """Verify that malformed LiveKit URLs fail validation."""
    with pytest.raises(ValidationError):
        Settings(LIVEKIT_URL="ftp://invalid.host.com")


def test_safe_summary_redaction(mock_settings: Settings):
    """Verify that get_safe_summary masks secrets and does not expose API secrets."""
    summary = mock_settings.get_safe_summary()
    assert "livekit_url_host" in summary
    assert "test.livekit.cloud" in summary["livekit_url_host"]
    # Ensure raw secret values are nowhere in the summary dict
    summary_str = str(summary)
    assert "test_secret" not in summary_str
    assert "test_key" not in summary_str


def test_empty_keys_default_to_none():
    """Verify that optional third-party keys default to None cleanly."""
    settings = Settings(
        LIVEKIT_API_KEY=SecretStr("k"),
        LIVEKIT_API_SECRET=SecretStr("s"),
        DEEPGRAM_API_KEY=None,
        OPENAI_API_KEY=None,
    )
    assert settings.DEEPGRAM_API_KEY is None
    assert settings.OPENAI_API_KEY is None

