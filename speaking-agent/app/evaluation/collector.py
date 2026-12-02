"""
Evaluation metrics collector that aggregates turn data from a finished ConversationSession
and prepares the final SpeakingEvaluationResult payload.
"""

from typing import List
from app.conversation.state import ConversationSession
from app.evaluation.models import SpeakingEvaluationResult, PhoneticError


class EvaluationCollector:
    """Aggregates conversation turns and builds evaluation-ready outputs."""

    @staticmethod
    def compile_session_summary(session: ConversationSession) -> SpeakingEvaluationResult:
        student_turns = [t for t in session.turns if t.speaker == "student"]
        total_speaking_seconds = sum(t.audio_duration_seconds for t in student_turns)

        # Baseline heuristic calculation (full LLM evaluation engine is Phase 4)
        has_turns = len(student_turns) > 0
        base_score = 85.0 if has_turns else 0.0

        return SpeakingEvaluationResult(
            session_id=session.session_id,
            student_id=session.metadata.student_id,
            tenant_id=session.metadata.tenant_id,
            pronunciation_score_pct=base_score,
            fluency_score_pct=base_score,
            grammar_score_pct=base_score,
            vocabulary_score_pct=base_score,
            accuracy_score_pct=base_score,
            cefr_level_estimated=session.metadata.level.value,
            ai_feedback=(
                f"Completed speaking practice session with {len(student_turns)} speech turns. "
                f"Continuous practice in {session.metadata.language.value.upper()} recommended."
            ),
            phonetic_errors=[],
            total_turns=len(session.turns),
            total_speaking_seconds=round(total_speaking_seconds, 1),
            metadata={
                "language": session.metadata.language.value,
                "mode": session.metadata.mode.value,
                "scenario": session.metadata.scenario.value,
            }
        )

