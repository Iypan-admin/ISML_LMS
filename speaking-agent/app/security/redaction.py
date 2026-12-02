"""
Sensitive data redaction utilities for logs, exceptions, and diagnostics.
Prevents credential leaks, PII exposure, and token leakage in production.
"""

import re
import logging
from typing import Any, Dict

# Regex patterns for common sensitive tokens
REDACTION_PATTERNS = [
    (re.compile(r"(Bearer\s+)[A-Za-z0-9\-_=]+\.[A-Za-z0-9\-_=]+\.?[A-Za-z0-9\-_=]*", re.IGNORECASE), r"\1[REDACTED_JWT]"),
    (re.compile(r"(api[_-]?key[\"']?\s*[:=]\s*[\"']?)([A-Za-z0-9_\-]{8,})([\"']?)", re.IGNORECASE), r"\1[REDACTED_KEY]\3"),
    (re.compile(r"(secret[\"']?\s*[:=]\s*[\"']?)([A-Za-z0-9_\-]{8,})([\"']?)", re.IGNORECASE), r"\1[REDACTED_SECRET]\3"),
    (re.compile(r"(password[\"']?\s*[:=]\s*[\"']?)([^\s\"',]+)([\"']?)", re.IGNORECASE), r"\1[REDACTED_PASSWORD]\3"),
    (re.compile(r"(LIVEKIT_API_SECRET[\"']?\s*[:=]\s*[\"']?)([^\s\"',]+)([\"']?)", re.IGNORECASE), r"\1[REDACTED]\3"),
    (re.compile(r"([a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+)", re.IGNORECASE), r"[REDACTED_EMAIL]"),
]


def redact_sensitive_text(text: str) -> str:
    """Scans and masks known credentials, tokens, and PII from a given string."""
    if not isinstance(text, str):
        return text

    redacted = text
    for pattern, replacement in REDACTION_PATTERNS:
        redacted = pattern.sub(replacement, redacted)
    return redacted


def redact_dictionary(data: Dict[str, Any]) -> Dict[str, Any]:
    """Recursively redacts sensitive dictionary keys and values."""
    sensitive_keys = {
        "password", "secret", "token", "api_key", "authorization",
        "livekit_api_secret", "jwt", "refresh_token"
    }

    cleaned: Dict[str, Any] = {}
    for k, v in data.items():
        if any(sk in k.lower() for sk in sensitive_keys):
            cleaned[k] = "[REDACTED]"
        elif isinstance(v, dict):
            cleaned[k] = redact_dictionary(v)
        elif isinstance(v, str):
            cleaned[k] = redact_sensitive_text(v)
        else:
            cleaned[k] = v
    return cleaned


class SensitiveDataFilter(logging.Filter):
    """
    Standard logging filter that redacts sensitive patterns from all log records.
    Attached to root or worker handlers in app.observability.logger.
    """
    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.msg, str):
            record.msg = redact_sensitive_text(record.msg)
        if record.args:
            if isinstance(record.args, dict):
                record.args = redact_dictionary(record.args)
            elif isinstance(record.args, tuple):
                record.args = tuple(
                    redact_sensitive_text(str(a)) if isinstance(a, str) else a
                    for a in record.args
                )
        return True

