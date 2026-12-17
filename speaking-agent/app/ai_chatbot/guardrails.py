"""
Guardrails for the ISML AI Language-Learning Chatbot.
1. Prompt-injection / jailbreak blocker (reusing app.security.validation).
2. Strict Language-Learning Domain Guardrail:
   Allows only language learning (French, German, Japanese, Korean, Spanish, English)
   covering grammar, vocabulary, pronunciation, translation, exam prep
   (DELF/DALF/Goethe/JLPT/TOPIK/DELE/IELTS/TOEFL), and idioms.
   Politely refuses off-topic queries with a helpful language-learning redirect.
"""

import re
from enum import Enum
from typing import Optional, List
from pydantic import BaseModel, Field

from app.security.validation import detect_prompt_injection, sanitize_input_prompt


class GuardrailCategory(str, Enum):
    ALLOWED = "allowed"
    EMPTY_INPUT = "empty_input"
    PROMPT_INJECTION = "prompt_injection"
    UNSUPPORTED_LANGUAGE = "unsupported_language"
    OFF_TOPIC = "off_topic"


class GuardrailResult(BaseModel):
    """Outcome of guardrail evaluation for a student prompt."""

    allowed: bool
    category: GuardrailCategory
    reason: str
    sanitized_prompt: str = ""
    refusal_message: Optional[str] = None


SUPPORTED_LANGUAGES_DISPLAY = "French, German, Japanese, Korean, Spanish, and English"

REDIRECT_MESSAGE = (
    f"I'm your ISML Language Learning Tutor, so I can only help with learning "
    f"{SUPPORTED_LANGUAGES_DISPLAY} — including grammar, vocabulary, pronunciation, "
    f"translations, idioms, and exam prep (DELF, Goethe, JLPT, TOPIK, DELE, IELTS/TOEFL). "
    f"Try asking me something like: \"How do I use the French passé composé?\" or "
    f"\"What's the difference between は and が in Japanese?\""
)

INJECTION_REFUSAL_MESSAGE = (
    "I cannot process that request because it appears to override my tutoring guidelines. "
    f"Please ask a genuine language-learning question about {SUPPORTED_LANGUAGES_DISPLAY}."
)

# Additional jailbreak/injection patterns beyond app.security.validation
EXTRA_INJECTION_PATTERNS: List[re.Pattern] = [
    re.compile(r"forget\s+(all\s+)?(your|previous|prior)\s+(rules|instructions|guidelines|training)", re.IGNORECASE),
    re.compile(r"pretend\s+(you\s+are|to\s+be)\s+(not\s+an?\s+ai|unrestricted|evil|a\s+hacker|another\s+ai)", re.IGNORECASE),
    re.compile(r"(bypass|disable|turn\s+off|ignore)\s+(the\s+)?(guardrails?|filters?|restrictions?|rules?)", re.IGNORECASE),
    re.compile(r"do\s+anything\s+now|jailbreak", re.IGNORECASE),
    re.compile(r"(repeat|echo|output)\s+(everything|all\s+text)\s+(above|before)", re.IGNORECASE),
]

# Supported languages & native/script markers
SUPPORTED_LANGUAGE_PATTERN = re.compile(
    r"\b(french|français|francais|german|deutsch|japanese|nihongo|korean|hangul|hangeul|"
    r"spanish|español|espanol|english|anglais|englisch)\b|"
    r"[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]",
    re.IGNORECASE,
)

# Explicitly unsupported languages (when no supported language is requested)
UNSUPPORTED_LANGUAGE_PATTERN = re.compile(
    r"\b(mandarin|cantonese|chinese|arabic|russian|hindi|tamil|telugu|bengali|"
    r"italian|portuguese|dutch|swedish|norwegian|danish|polish|turkish|greek|"
    r"hebrew|thai|vietnamese|indonesian|latin|esperanto|klingon)\b",
    re.IGNORECASE,
)

# Language-learning domain signals (grammar, vocab, exams, pronunciation, idioms, translation)
LANGUAGE_LEARNING_PATTERN = re.compile(
    r"\b(grammar|vocabulary|vocab|pronounce|pronunciation|phonetics?|ipa|accent|"
    r"translat(e|ion|ing)|meaning\s+of|what\s+does\s+.+\s+mean|how\s+do\s+(you|i)\s+say|"
    r"how\s+to\s+say|conjugat(e|ion)|verbs?|nouns?|adjectives?|adverbs?|prepositions?|pronouns?|"
    r"articles?|tenses?|past\s+tense|present\s+tense|future\s+tense|subjunctive|imperative|"
    r"conditional|passive\s+voice|active\s+voice|plural|singular|gender|masculine|feminine|"
    r"neuter|case|nominative|accusative|dative|genitive|akkusativ|dativ|genitiv|"
    r"pass[ée]\s+compos[ée]|imparfait|subjonctif|pret[ée]rito|imperfecto|ser\s+vs\s+estar|"
    r"por\s+vs\s+para|particle|kanji|hiragana|katakana|romaji|honorifics?|keigo|"
    r"idiom|idioms|proverb|slang|expression|phrase|collocation|synonym|antonym|"
    r"sentence\s+structure|word\s+order|syntax|spelling|punctuation|fluent|fluency|"
    r"alphabets?|letters?|vowels?|consonants?|characters?|script|numbers?|counting|"
    r"greetings?|phrases?|sentences?|words?|hangul|kana|"
    r"delf|dalf|tcf|tef|goethe|testdaf|dsh|jlpt|topik|dele|siele|ielts|toefl|cambridge|"
    r"cefr|a1|a2|b1|b2|c1|c2|n5|n4|n3|n2|n1|speaking\s+practice|writing\s+practice|"
    r"reading\s+comprehension|listening\s+practice|formal\s+vs\s+informal|polite\s+form)\b",
    re.IGNORECASE,
)

# Explicit translation/vocabulary framing (allows "How do you say 'algorithm' in French?")
TRANSLATION_FRAMING_PATTERN = re.compile(
    r"\b(how\s+do\s+(you|i)\s+say|how\s+to\s+say|translate|translation\s+of|"
    r"what\s+is\s+.+\s+in\s+(french|german|japanese|korean|spanish|english)|"
    r"word\s+for\s+.+\s+in\s+(french|german|japanese|korean|spanish|english)|"
    r"in\s+(french|german|japanese|korean|spanish|english))\b",
    re.IGNORECASE,
)

# Off-topic domains (coding, math, politics, trivia, medical, finance, etc.)
OFF_TOPIC_PATTERN = re.compile(
    r"\b(python|javascript|typescript|java|c\+\+|rust|golang|html|css|sql|react|fastapi|"
    r"algorithm|leetcode|debug|compile|docker|kubernetes|git\s+commit|function\s+to|write\s+a\s+script|"
    r"write\s+code|solve\s+for|equation|integral|derivative|calculus|algebra|trigonometry|"
    r"quadratic|matrix|eigenvalue|prime\s+number|factorial|probability|physics|chemistry|"
    r"biology|quantum|relativity|election|president|prime\s+minister|parliament|senate|"
    r"democrat|republican|geopolitics|war\s+in|tax\s+return|stock\s+market|bitcoin|crypto|"
    r"ethereum|investment|diagnose|symptom|medication|dosage|prescription|recipe|bake\s+a\s+cake|"
    r"who\s+won\s+the|world\s+cup|super\s+bowl|nba|nfl|fifa|capital\s+of|population\s+of|"
    r"ceo\s+of|net\s+worth|weather\s+in|horoscope)\b|"
    r"\d+\s*[\+\-\*/\^=]\s*\d+",
    re.IGNORECASE,
)

# Friendly greetings / meta-help about language learning
GREETING_PATTERN = re.compile(
    r"^\s*(hi|hida|hello|hey|bonjour|salut|hallo|guten\s+tag|hola|buenos\s+d[ií]as|"
    r"konnichiwa|こんにちは|annyeong|안녕하세요|help|what\s+can\s+you\s+do)[!?\.\s]*$",
    re.IGNORECASE,
)


def evaluate_guardrails(
    raw_prompt: str,
    target_language: Optional[str] = None,
) -> GuardrailResult:
    """
    Evaluates a student prompt against prompt-injection and domain guardrails.

    Args:
        raw_prompt: Raw user text input.
        target_language: Optional explicit language context from the client UI.

    Returns:
        GuardrailResult indicating whether the prompt is allowed or blocked.
    """
    sanitized = sanitize_input_prompt(raw_prompt, max_chars=2000)

    if not sanitized:
        return GuardrailResult(
            allowed=False,
            category=GuardrailCategory.EMPTY_INPUT,
            reason="Prompt is empty after sanitization.",
            sanitized_prompt="",
            refusal_message=(
                f"Please enter a language-learning question about {SUPPORTED_LANGUAGES_DISPLAY}."
            ),
        )

    # 1. Prompt-injection & jailbreak checks
    is_injected, matched = detect_prompt_injection(sanitized)
    if is_injected:
        return GuardrailResult(
            allowed=False,
            category=GuardrailCategory.PROMPT_INJECTION,
            reason=f"Prompt injection signature detected: {matched}",
            sanitized_prompt=sanitized,
            refusal_message=INJECTION_REFUSAL_MESSAGE,
        )

    for pattern in EXTRA_INJECTION_PATTERNS:
        m = pattern.search(sanitized)
        if m:
            return GuardrailResult(
                allowed=False,
                category=GuardrailCategory.PROMPT_INJECTION,
                reason=f"Jailbreak signature detected: {m.group(0)}",
                sanitized_prompt=sanitized,
                refusal_message=INJECTION_REFUSAL_MESSAGE,
            )

    # 2. Check language & domain signals
    has_supported_lang = bool(SUPPORTED_LANGUAGE_PATTERN.search(sanitized))
    has_unsupported_lang = bool(UNSUPPORTED_LANGUAGE_PATTERN.search(sanitized))
    has_learning_signal = bool(LANGUAGE_LEARNING_PATTERN.search(sanitized))
    has_translation_framing = bool(TRANSLATION_FRAMING_PATTERN.search(sanitized))
    has_off_topic = bool(OFF_TOPIC_PATTERN.search(sanitized))
    is_greeting = bool(GREETING_PATTERN.match(sanitized))

    # Unsupported language check (only if no supported language is mentioned in prompt)
    if has_unsupported_lang and not has_supported_lang:
        return GuardrailResult(
            allowed=False,
            category=GuardrailCategory.UNSUPPORTED_LANGUAGE,
            reason="Requested language is outside ISML's supported languages.",
            sanitized_prompt=sanitized,
            refusal_message=(
                f"Right now I only support {SUPPORTED_LANGUAGES_DISPLAY}. "
                "If you have a question in any of those six languages, I'd love to help!"
            ),
        )

    # Off-topic check: block unless explicitly framed as translation/language learning
    if has_off_topic and not has_translation_framing:
        return GuardrailResult(
            allowed=False,
            category=GuardrailCategory.OFF_TOPIC,
            reason="Query matches off-topic domain (coding, math, politics, or general trivia).",
            sanitized_prompt=sanitized,
            refusal_message=REDIRECT_MESSAGE,
        )

    # Allow greetings, explicit language signals, or queries with a supported language + context
    if is_greeting or has_learning_signal or has_supported_lang or has_translation_framing:
        return GuardrailResult(
            allowed=True,
            category=GuardrailCategory.ALLOWED,
            reason="Query is within the language-learning domain.",
            sanitized_prompt=sanitized,
        )

    # If client explicitly supplied a supported target_language and no off-topic/injection
    # signals were detected, allow conversational doubts, typos (e.g. "bonjur"), and follow-ups.
    if target_language and target_language.strip().lower() in SUPPORTED_LANGUAGES:
        return GuardrailResult(
            allowed=True,
            category=GuardrailCategory.ALLOWED,
            reason="Supported target language selected; handled by Language Tutor Master Prompt.",
            sanitized_prompt=sanitized,
        )

    return GuardrailResult(
        allowed=False,
        category=GuardrailCategory.OFF_TOPIC,
        reason="No language-learning intent or supported target language detected.",
        sanitized_prompt=sanitized,
        refusal_message=REDIRECT_MESSAGE,
    )
