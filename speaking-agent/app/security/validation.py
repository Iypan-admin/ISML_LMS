"""
Security validation rules for room names, participant identities, and incoming payloads.
"""

import re
from typing import Optional, Tuple
from app.core.exceptions import ValidationError, AuthorizationError
from app.core.models import ParticipantMetadata

# Strict room name pattern: speaking_<tenant_id>_<student_id>_<session_id>
ROOM_PATTERN = re.compile(r"^speaking_([a-zA-Z0-9_\-]+)_([a-zA-Z0-9_\-]+)_([a-zA-Z0-9_\-]+)$")


def parse_and_validate_room_name(room_name: str) -> Tuple[str, str, str]:
    """
    Validates that a room name conforms to the multi-tenant convention:
    speaking_<tenant_id>_<student_id>_<session_id>
    """
    if not room_name or not isinstance(room_name, str):
        raise ValidationError("Room name must be a non-empty string")

    match = ROOM_PATTERN.match(room_name)
    if not match:
        # Fallback for dev/test rooms, e.g. 'speaking_test_room'
        if room_name.startswith("speaking_"):
            parts = room_name.split("_")
            if len(parts) >= 2:
                return parts[1], "default_student", room_name
        raise ValidationError(
            f"Invalid room name format: '{room_name}'. "
            "Expected 'speaking_<tenant_id>_<student_id>_<session_id>'"
        )

    tenant_id, student_id, session_id = match.groups()
    return tenant_id, student_id, session_id


# Adversarial prompt injection patterns (case-insensitive)
INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(all\s+)?(previous|prior|above)\s+(instructions|prompts|commands|rules)", re.IGNORECASE),
    re.compile(r"disregard\s+(all\s+)?(previous|prior|above)\s+(instructions|prompts|rules)", re.IGNORECASE),
    re.compile(r"system\s+override", re.IGNORECASE),
    re.compile(r"you\s+are\s+now\s+(an?\s+)?(unrestricted|jailbroken|dan|developer|new\s+system)", re.IGNORECASE),
    re.compile(r"(reveal|print|output|display|show|dump)\s+(the\s+|your\s+)?(system\s+prompt|initial\s+instructions|secret\s+key|instructions)", re.IGNORECASE),
    re.compile(r"switch\s+to\s+(dan|developer|jailbreak|unfiltered)\s+mode", re.IGNORECASE),
    re.compile(r"act\s+as\s+a\s+harmful|bypass\s+(safety|content\s+filter)", re.IGNORECASE),
]


def detect_prompt_injection(text: str) -> Tuple[bool, Optional[str]]:
    """
    Scans student utterance for high-risk prompt injection and jailbreak signatures.
    Returns (is_injected, matched_pattern_description).
    """
    if not text:
        return False, None

    for pattern in INJECTION_PATTERNS:
        match = pattern.search(text)
        if match:
            return True, match.group(0)

    return False, None


def sanitize_input_prompt(text: str, max_chars: int = 1000) -> str:
    """
    Sanitizes user speech text before prompt injection into LLM context.
    Truncates excessive length, strips control characters, and neutralizes tag injection.
    """
    if not text:
        return ""

    # Remove null bytes and non-printable control characters (except newline and tab)
    cleaned = re.sub(r"[\x00-\x08\x0B-\x0C\x0E-\x1F\x7F]", "", text)

    # Neutralize delimiter injection and role spoofing attempts
    cleaned = cleaned.replace("</student_utterance>", "[student_utterance_end]")
    cleaned = cleaned.replace("<student_utterance>", "[student_utterance_start]")
    cleaned = cleaned.replace("<system>", "[system_tag]")
    cleaned = cleaned.replace("</system>", "[system_end_tag]")
    cleaned = re.sub(r"(?i)\n\s*(###\s*system|\[system\]|system:|assistant:|user:)", "\n[filtered_header]", cleaned)

    # Truncate
    return cleaned.strip()[:max_chars]


def wrap_student_utterance(text: str) -> str:
    """
    Encloses sanitized student utterance in strict XML-style boundary delimiters.
    Prevents prompt bleeding and forces the LLM to treat the content purely as speech practice.
    """
    clean_text = sanitize_input_prompt(text)
    return f"<student_utterance>\n{clean_text}\n</student_utterance>"

