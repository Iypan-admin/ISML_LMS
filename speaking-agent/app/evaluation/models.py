"""
Evaluation data contracts and models aligned with ISML LMS Prisma SpeakingAIEvaluations schema.
Prepares Phase 4 evaluation pipeline without modifying database tables.
"""

from typing import Optional, List, Dict, Any
from datetime import datetime
from pydantic import BaseModel, Field


class PhoneticError(BaseModel):
    """Represents a phonetic or pronunciation inaccuracy detected during speech."""
    word: str
    expected_phonetic: str
    detected_phonetic: str
    start_time_offset: float = 0.0
    end_time_offset: float = 0.0
    severity: str = Field(default="minor", description="'minor', 'moderate', 'severe'")


class SpeakingEvaluationResult(BaseModel):
    """
    Evaluation scorecard payload matching Prisma SpeakingAIEvaluations model.
    Produced upon completion of a speaking session.
    """
    session_id: str
    student_id: str
    tenant_id: str
    pronunciation_score_pct: float = Field(..., ge=0.0, le=100.0)
    fluency_score_pct: float = Field(..., ge=0.0, le=100.0)
    grammar_score_pct: float = Field(..., ge=0.0, le=100.0)
    vocabulary_score_pct: float = Field(..., ge=0.0, le=100.0)
    accuracy_score_pct: float = Field(..., ge=0.0, le=100.0)
    cefr_level_estimated: str = Field(default="A1")
    ai_feedback: str = Field(..., description="Personalized feedback and improvement suggestions")
    phonetic_errors: List[PhoneticError] = Field(default_factory=list)
    total_turns: int = 0
    total_speaking_seconds: float = 0.0
    created_at: datetime = Field(default_factory=datetime.utcnow)
    metadata: Dict[str, Any] = Field(default_factory=dict)

