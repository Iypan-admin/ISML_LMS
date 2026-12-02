"""
Security unit tests for sensitive data redaction, input sanitization, and room validation.
"""

import pytest
import logging
from app.security.redaction import redact_sensitive_text, redact_dictionary, SensitiveDataFilter
from app.security.validation import parse_and_validate_room_name, sanitize_input_prompt
from app.core.exceptions import ValidationError


def test_redact_sensitive_text():
    """Verify regex redaction masks bearer tokens, secrets, passwords, and emails."""
    text = (
        "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.t-IDc "
        "and api_key='sk-1234567890abcdef' and password=SuperSecretPassword123 "
        "student email is user@isml-academy.org"
    )
    redacted = redact_sensitive_text(text)

    assert "[REDACTED_JWT]" in redacted
    assert "[REDACTED_KEY]" in redacted
    assert "[REDACTED_PASSWORD]" in redacted
    assert "[REDACTED_EMAIL]" in redacted
    assert "SuperSecretPassword123" not in redacted
    assert "user@isml-academy.org" not in redacted


def test_redact_dictionary():
    """Verify recursive dictionary masking on sensitive keys."""
    raw_dict = {
        "student_id": "std_001",
        "livekit_api_secret": "raw_secret_value",
        "nested": {
            "password": "my_password",
            "token": "raw_token",
            "normal_field": "public_data",
        }
    }
    cleaned = redact_dictionary(raw_dict)
    assert cleaned["student_id"] == "std_001"
    assert cleaned["livekit_api_secret"] == "[REDACTED]"
    assert cleaned["nested"]["password"] == "[REDACTED]"
    assert cleaned["nested"]["token"] == "[REDACTED]"
    assert cleaned["nested"]["normal_field"] == "public_data"


def test_sensitive_data_logging_filter():
    """Verify SensitiveDataFilter intercepts and redacts log records."""
    filter_instance = SensitiveDataFilter()
    record = logging.LogRecord(
        name="test",
        level=logging.INFO,
        pathname="",
        lineno=0,
        msg="Connecting with api_key: secret_api_key_12345678",
        args=(),
        exc_info=None,
    )
    filter_instance.filter(record)
    assert "[REDACTED_KEY]" in record.msg
    assert "secret_api_key_12345678" not in record.msg


def test_room_name_validation_conventions():
    """Verify room name parsing adheres to multi-tenant structure."""
    valid_room = "speaking_tenant1_student99_sessionABC"
    tenant, student, session = parse_and_validate_room_name(valid_room)
    assert tenant == "tenant1"
    assert student == "student99"
    assert session == "sessionABC"

    with pytest.raises(ValidationError):
        parse_and_validate_room_name("invalid_room_name_format")


def test_sanitize_input_prompt():
    """Verify input prompt sanitization strips null bytes and enforces character bounds."""
    dangerous_input = "Hello \x00\x08world! " + ("A" * 2000)
    sanitized = sanitize_input_prompt(dangerous_input, max_chars=500)
    assert "\x00" not in sanitized
    assert "\x08" not in sanitized
    assert len(sanitized) <= 500
    assert sanitized.startswith("Hello world!")

