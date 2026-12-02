"""
Unit tests for ConversationSession, SessionManager, and Concurrency limits.
"""

import pytest
from app.core.models import (
    ParticipantMetadata,
    TargetLanguage,
    ProficiencyLevel,
    SessionStateEnum,
)
from app.core.exceptions import SessionLimitExceededError
from app.conversation.session_manager import SessionManager
from app.conversation.state import ConversationSession
from app.conversation.orchestrator import ConversationOrchestrator


def test_session_state_lifecycle(conversation_session: ConversationSession):
    """Verify state transitions and duration calculations."""
    assert conversation_session.state == SessionStateEnum.ACTIVE
    assert conversation_session.duration_seconds >= 0.0

    # Add a student turn
    turn1 = conversation_session.add_turn("student", "Hello coach", duration=2.5)
    assert turn1.speaker == "student"
    assert turn1.transcription == "Hello coach"
    assert len(conversation_session.turns) == 1
    assert len(conversation_session.llm_history) == 1
    assert conversation_session.llm_history[0]["role"] == "user"

    # Add an agent turn
    turn2 = conversation_session.add_turn("agent", "Hi! How are you?", latency_ms=120.5)
    assert turn2.speaker == "agent"
    assert len(conversation_session.turns) == 2
    assert conversation_session.llm_history[1]["role"] == "assistant"

    conversation_session.complete()
    assert conversation_session.state == SessionStateEnum.COMPLETED


def test_session_manager_concurrency_ceiling(session_manager: SessionManager):
    """Verify that exceeding max_concurrent raises SessionLimitExceededError."""
    # Register up to max_concurrent (5)
    for i in range(5):
        meta = ParticipantMetadata(
            student_id=f"student_{i}",
            tenant_id="tenant_1",
            session_id=f"session_{i}",
        )
        session_manager.create_session(meta)

    assert session_manager.active_count() == 5

    # 6th session must be rejected with capacity error
    overflow_meta = ParticipantMetadata(
        student_id="student_overflow",
        tenant_id="tenant_1",
        session_id="session_overflow",
    )
    with pytest.raises(SessionLimitExceededError):
        session_manager.create_session(overflow_meta)

    # Releasing one session allows a new one
    session_manager.remove_session("session_0")
    assert session_manager.active_count() == 4
    session_manager.create_session(overflow_meta)
    assert session_manager.active_count() == 5


@pytest.mark.asyncio
async def test_orchestrator_turn_flow(
    conversation_session: ConversationSession, orchestrator: ConversationOrchestrator
):
    """Verify end-to-end turn processing in ConversationOrchestrator."""
    ai_text, ai_audio = await orchestrator.process_student_speech(
        session=conversation_session,
        speech_text="I want to practice my Spanish speaking skills.",
        audio_duration_seconds=3.0,
    )

    assert len(ai_text) > 0
    assert isinstance(ai_audio, bytes)
    assert len(ai_audio) > 0
    # Both student turn and agent turn should be recorded
    assert len(conversation_session.turns) == 2
    assert conversation_session.turns[0].speaker == "student"
    assert conversation_session.turns[1].speaker == "agent"

