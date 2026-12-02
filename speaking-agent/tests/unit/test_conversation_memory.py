"""
Unit tests for Bounded Conversation Memory and Rolling Summary.
Verifies that conversation history stays strictly bounded to the configured turn window (e.g. 10 turns)
and that older turns are safely compressed into the rolling summary to prevent token inflation.
"""

import pytest
from app.core.models import ParticipantMetadata, TargetLanguage, ProficiencyLevel
from app.conversation.state import ConversationSession


def test_bounded_history_within_capacity():
    """Verify history up to 10 turns is stored directly in llm_history without eviction."""
    meta = ParticipantMetadata(
        student_id="student_1",
        tenant_id="tenant_1",
        session_id="session_mem_1",
    )
    session = ConversationSession(session_id="session_mem_1", metadata=meta, max_history_turns=10)
    session.system_prompt = "You are a speaking coach."

    for i in range(5):
        session.add_turn("student", f"Student turn {i + 1}")
        session.add_turn("agent", f"Coach turn {i + 1}")

    # Exactly 10 turns added
    assert len(session.turns) == 10
    assert len(session.llm_history) == 10
    assert session.rolling_summary is None

    # Context messages should have system prompt + 10 history turns
    context = session.get_llm_context_messages()
    assert len(context) == 11
    assert context[0]["role"] == "system"


def test_sliding_window_overflow_generates_rolling_summary():
    """Verify that adding turns beyond max_history_turns evicts oldest messages into rolling_summary."""
    meta = ParticipantMetadata(
        student_id="student_1",
        tenant_id="tenant_1",
        session_id="session_mem_overflow",
    )
    # Configure a small window of 4 turns for testing
    session = ConversationSession(session_id="session_mem_overflow", metadata=meta, max_history_turns=4)
    session.system_prompt = "You are a German speaking coach."

    # Add 6 turns
    session.add_turn("student", "Guten Tag!")
    session.add_turn("agent", "Hallo! Wie geht es dir?")
    session.add_turn("student", "Mir geht es gut, danke.")
    session.add_turn("agent", "Was machst du heute?")
    # Turns 5 and 6: will trigger eviction of turns 1 and 2
    session.add_turn("student", "Ich lerne Deutsch.")
    session.add_turn("agent", "Toll! Deutsch ist eine schöne Sprache.")

    # All 6 turns are preserved in turns log
    assert len(session.turns) == 6
    # Active LLM history is bounded strictly to max_history_turns (4)
    assert len(session.llm_history) == 4

    # Evicted messages must be summarized in rolling_summary
    assert session.rolling_summary is not None
    assert "Student: Guten Tag!" in session.rolling_summary or "Guten Tag" in session.rolling_summary
    assert "Hallo! Wie geht es dir?" in session.rolling_summary

    # Context messages should include system prompt, rolling summary, and the 4 active turns
    context = session.get_llm_context_messages()
    assert len(context) == 6  # 1 system + 1 summary + 4 turns
    assert context[0]["role"] == "system"
    assert "You are a German speaking coach" in context[0]["content"]
    assert context[1]["role"] == "system"
    assert "[EARLIER CONVERSATION TOPICS & CONTEXT]" in context[1]["content"]

