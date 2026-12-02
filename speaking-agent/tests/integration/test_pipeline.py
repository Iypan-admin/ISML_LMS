"""
Integration tests for the complete VoiceAgentSession pipeline.
Tests session initialization, multilingual prompts, turn execution, and evaluation synthesis.
"""

import pytest
import json
from app.config.settings import Settings
from app.conversation.session_manager import SessionManager
from app.agent.voice_agent import VoiceAgentSession
from app.core.models import TargetLanguage, ProficiencyLevel, LearningMode, PracticeScenario


@pytest.mark.asyncio
async def test_voice_agent_session_full_lifecycle(mock_settings: Settings, session_manager: SessionManager):
    """
    Simulates a complete student voice session:
    Join -> Initialize -> Speech Turns -> Evaluation Summary -> Teardown.
    """
    metadata_json = json.dumps({
        "student_id": "student_qa_42",
        "tenant_id": "tenant_isml_qa",
        "session_id": "sess_flow_101",
        "language": "de",
        "level": "B1",
        "mode": "PERSONAL_PRACTICE",
        "scenario": "ROLEPLAY",
    })

    agent_session = VoiceAgentSession(
        settings=mock_settings,
        session_manager=session_manager,
        room_name="speaking_tenant_isml_qa_student_qa_42_sess_flow_101",
        participant_identity="student_qa_42",
        participant_metadata_str=metadata_json,
    )

    # 1. Initialize
    await agent_session.initialize()
    assert agent_session.session is not None
    assert agent_session.metadata.language == TargetLanguage.GERMAN
    assert agent_session.metadata.level == ProficiencyLevel.B1
    assert "Du bist der offizielle KI-Sprechtrainer" in agent_session.session.system_prompt
    assert session_manager.active_count() == 1

    # 2. Turn 1: Student speaks
    response_1 = await agent_session.handle_speech_input(
        text="Guten Tag! Ich möchte ein Zimmer reservieren.",
        duration=3.2,
    )
    assert response_1 is not None
    assert len(response_1) > 0
    assert len(agent_session.session.turns) == 2

    # 3. Turn 2: Student replies
    response_2 = await agent_session.handle_speech_input(
        text="Für zwei Nächte bitte, von Freitag bis Sonntag.",
        duration=2.8,
    )
    assert response_2 is not None
    assert len(agent_session.session.turns) == 4

    # 4. Conclude session
    await agent_session.close(success=True)
    assert agent_session.session is None
    assert session_manager.active_count() == 0


@pytest.mark.asyncio
async def test_voice_agent_metadata_mismatch_raises_authorization_error(
    mock_settings: Settings, session_manager: SessionManager
):
    """
    Security Verification: Tampered or mismatched participant claims MUST be rejected
    with AuthorizationError. Never trust arbitrary participant metadata.
    """
    from app.core.exceptions import AuthorizationError

    mismatched_metadata = json.dumps({
        "student_id": "attacker_id",
        "tenant_id": "victim_tenant",
        "session_id": "sess_123",
        "language": "de",
        "level": "A1",
    })

    agent = VoiceAgentSession(
        settings=mock_settings,
        session_manager=session_manager,
        room_name="speaking_other_tenant_legit_student_sess_123",
        participant_identity="attacker_id",
        participant_metadata_str=mismatched_metadata,
    )

    with pytest.raises(AuthorizationError) as exc_info:
        await agent.initialize()

    assert "do not match room envelope" in str(exc_info.value)



@pytest.mark.asyncio
@pytest.mark.parametrize("lang,level,expected_keyword", [
    (TargetLanguage.ENGLISH, ProficiencyLevel.B2, "CEFR Level B2"),
    (TargetLanguage.GERMAN, ProficiencyLevel.A2, "Du bist der offizielle KI-Sprechtrainer"),
    (TargetLanguage.FRENCH, ProficiencyLevel.B1, "Tu es le coach d'expression orale"),
    (TargetLanguage.SPANISH, ProficiencyLevel.A1, "Eres el entrenador de expresión oral"),
    (TargetLanguage.JAPANESE, ProficiencyLevel.N3, "あなたはISML語学アカデミーの公認AIスピーキングコーチです"),
])
async def test_multilingual_prompt_generation(
    mock_settings: Settings,
    session_manager: SessionManager,
    lang: TargetLanguage,
    level: ProficiencyLevel,
    expected_keyword: str,
):
    """Verify that system prompts are correctly formulated for each of the 5 languages."""
    metadata_json = json.dumps({
        "student_id": "std_multi",
        "tenant_id": "tenant_multi",
        "session_id": f"sess_{lang.value}_{level.value}",
        "language": lang.value,
        "level": level.value,
    })

    agent = VoiceAgentSession(
        settings=mock_settings,
        session_manager=session_manager,
        room_name=f"speaking_tenant_multi_std_multi_sess_{lang.value}_{level.value}",
        participant_identity="std_multi",
        participant_metadata_str=metadata_json,
    )

    await agent.initialize()
    assert expected_keyword in agent.session.system_prompt
    await agent.close()

