"""
Unit tests for Multilingual Prompt Scaffolding (CEFR & JLPT Speaking Proficiency).
Verifies German, French, Spanish, Japanese, and English prompt constraints,
target-language locking, turn conciseness rules, and injection barriers.
"""

import pytest
from app.core.models import (
    TargetLanguage,
    ProficiencyLevel,
    LearningMode,
    PracticeScenario,
)
from app.languages.prompts import (
    build_system_prompt,
    CEFR_LEVEL_GUIDES,
    JLPT_SPEAKING_STRATEGY,
    PERSONA_TEMPLATES,
)


def test_cefr_prompts_german():
    """Verify German CEFR levels contain correct grammar and pedagogical constraints."""
    prompt_a1 = build_system_prompt(TargetLanguage.GERMAN, ProficiencyLevel.A1)
    assert "Du bist der offizielle KI-Sprechtrainer" in prompt_a1
    assert "A1" in prompt_a1
    assert "Präsens" in prompt_a1
    assert "1-2 Sätze" in prompt_a1
    assert "TARGET LANGUAGE RETENTION" in prompt_a1

    prompt_b1 = build_system_prompt(TargetLanguage.GERMAN, ProficiencyLevel.B1)
    assert "B1" in prompt_b1
    assert "Konjunktiv II" in prompt_a1 or "Konjunktiv II" in prompt_b1


def test_cefr_prompts_french():
    """Verify French CEFR levels contain correct French pedagogical constraints."""
    prompt_a1 = build_system_prompt(TargetLanguage.FRENCH, ProficiencyLevel.A1)
    assert "coach d'expression orale" in prompt_a1
    assert "A1" in prompt_a1
    assert "Présent de l'indicatif" in prompt_a1

    prompt_b1 = build_system_prompt(TargetLanguage.FRENCH, ProficiencyLevel.B1)
    assert "B1" in prompt_b1
    assert "passé composé" in prompt_b1


def test_cefr_prompts_spanish():
    """Verify Spanish CEFR levels contain correct Spanish pedagogical constraints."""
    prompt_a1 = build_system_prompt(TargetLanguage.SPANISH, ProficiencyLevel.A1)
    assert "entrenador de expresión oral" in prompt_a1
    assert "A1" in prompt_a1
    assert "Presente de indicativo" in prompt_a1

    prompt_b2 = build_system_prompt(TargetLanguage.SPANISH, ProficiencyLevel.B2)
    assert "B2" in prompt_b2
    assert "Subjuntivo" in prompt_b2


def test_jlpt_speaking_strategy_japanese():
    """Verify Japanese JLPT oral speaking strategy from N5 beginner to N1 advanced."""
    prompt_n5 = build_system_prompt(TargetLanguage.JAPANESE, ProficiencyLevel.N5)
    assert "ISML語学アカデミーの公認AIスピーキングコーチ" in prompt_n5
    assert "N5" in prompt_n5
    assert "丁寧語" in prompt_n5
    assert "漢字" in prompt_n5

    prompt_n1 = build_system_prompt(TargetLanguage.JAPANESE, ProficiencyLevel.N1)
    assert "N1" in prompt_n1
    assert "四字熟語" in prompt_n1 or "敬語" in prompt_n1


def test_cefr_prompts_english():
    """Verify English CEFR levels contain correct syntax and vocabulary guidance."""
    prompt_a1 = build_system_prompt(TargetLanguage.ENGLISH, ProficiencyLevel.A1)
    assert "AI Speaking Coach" in prompt_a1
    assert "Level A1" in prompt_a1
    assert "Present simple tense" in prompt_a1


def test_universal_coaching_directives():
    """Verify all system prompts include turn limits, gentle recasting, and anti-injection."""
    for lang in [
        TargetLanguage.GERMAN,
        TargetLanguage.FRENCH,
        TargetLanguage.SPANISH,
        TargetLanguage.JAPANESE,
        TargetLanguage.ENGLISH,
    ]:
        prompt = build_system_prompt(lang, ProficiencyLevel.A1)
        assert "2 to 3 sentences" in prompt
        assert "GENTLE RECAST" in prompt
        assert "ENGAGING QUESTION" in prompt
        assert "<student_utterance>" in prompt
        assert "SECURITY & PROMPT-INJECTION" in prompt


def test_structured_vs_personal_practice_mode():
    """Verify learning mode scenarios are injected cleanly into the prompt."""
    structured_prompt = build_system_prompt(
        TargetLanguage.ENGLISH,
        ProficiencyLevel.B1,
        mode=LearningMode.STRUCTURED,
        lesson_context="Unit 4: Job Interview Preparation",
    )
    assert "[STRUCTURED CURRICULUM DRILL]" in structured_prompt
    assert "Unit 4: Job Interview Preparation" in structured_prompt

    practice_prompt = build_system_prompt(
        TargetLanguage.ENGLISH,
        ProficiencyLevel.B1,
        mode=LearningMode.PERSONAL_PRACTICE,
        scenario=PracticeScenario.INTERVIEW_PREP,
    )
    assert "[CONVERSATIONAL PRACTICE - Interview Prep]" in practice_prompt
