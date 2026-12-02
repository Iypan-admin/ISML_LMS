"""
Core Pydantic data models and schemas for ISML Speaking Agent.
"""

from enum import Enum
from typing import Optional, Dict, Any, List
from datetime import datetime
from pydantic import BaseModel, Field, field_validator


class TargetLanguage(str, Enum):
    GERMAN = "de"
    FRENCH = "fr"
    SPANISH = "es"
    JAPANESE = "ja"
    ENGLISH = "en"
    KOREAN = "ko"


class ProficiencyLevel(str, Enum):
    # CEFR Levels
    A1 = "A1"
    A2 = "A2"
    B1 = "B1"
    B2 = "B2"
    C1 = "C1"
    C2 = "C2"
    # JLPT Levels (Japanese)
    N5 = "N5"
    N4 = "N4"
    N3 = "N3"
    N2 = "N2"
    N1 = "N1"
    # TOPIK Levels (Korean)
    LEVEL_1 = "Level 1"
    LEVEL_2 = "Level 2"
    LEVEL_3 = "Level 3"
    LEVEL_4 = "Level 4"
    LEVEL_5 = "Level 5"
    LEVEL_6 = "Level 6"


class LearningMode(str, Enum):
    STRUCTURED = "STRUCTURED"
    PERSONAL_PRACTICE = "PERSONAL_PRACTICE"


class PracticeScenario(str, Enum):
    FREE_CONVERSATION = "FREE_CONVERSATION"
    ROLEPLAY = "ROLEPLAY"
    TOPIC_SPEAKING = "TOPIC_SPEAKING"
    PRONUNCIATION_DRILL = "PRONUNCIATION_DRILL"
    INTERVIEW_PREP = "INTERVIEW_PREP"
    MOCK_EXAM = "MOCK_EXAM"


class ParticipantMetadata(BaseModel):
    """
    Validated metadata payload issued by LMS backend and attached to LiveKit token.
    Enforces tenant scoping, student identity, and course context.
    """
    student_id: str = Field(..., description="Unique UUID/ID of the LMS student")
    tenant_id: str = Field(..., description="Institution/Tenant isolation ID")
    session_id: str = Field(..., description="LMS speaking session ID")
    language: TargetLanguage = Field(default=TargetLanguage.ENGLISH)
    level: ProficiencyLevel = Field(default=ProficiencyLevel.A1)
    mode: LearningMode = Field(default=LearningMode.PERSONAL_PRACTICE)
    scenario: PracticeScenario = Field(default=PracticeScenario.FREE_CONVERSATION)
    activity_id: Optional[str] = Field(None, description="Linked SpeakingActivity ID if structured mode")
    course_id: Optional[str] = Field(None, description="Linked Course ID")
    lesson_id: Optional[str] = Field(None, description="Linked Lesson ID")
    max_duration_seconds: int = Field(default=900, ge=60, le=3600, description="Max session duration (default 15m)")

    @field_validator("student_id", "tenant_id", "session_id")
    @classmethod
    def validate_non_empty(cls, v: str) -> str:
        if not v or not v.strip():
            raise ValueError("Field cannot be empty or blank")
        return v.strip()


class WordTiming(BaseModel):
    """Word-level timing and confidence score."""
    word: str
    start: float = 0.0
    end: float = 0.0
    confidence: float = 1.0


class TranscriptionResult(BaseModel):
    """Structured transcription result returned by STT providers."""
    text: str
    language: TargetLanguage = TargetLanguage.ENGLISH
    confidence: float = Field(default=1.0, ge=0.0, le=1.0)
    duration_seconds: float = 0.0
    latency_ms: float = 0.0
    words: List[WordTiming] = Field(default_factory=list)
    is_empty: bool = False
    provider_name: str = "stt"
    metadata: Dict[str, Any] = Field(default_factory=dict)


class AudioTurn(BaseModel):
    """Represents a single conversational turn (student or AI)."""
    turn_id: str
    speaker: str = Field(..., description="'student' or 'agent'")
    transcription: str
    audio_duration_seconds: float = 0.0
    latency_ms: float = 0.0
    timestamp: datetime = Field(default_factory=datetime.utcnow)
    metadata: Dict[str, Any] = Field(default_factory=dict)


class SessionStateEnum(str, Enum):
    INITIALIZING = "INITIALIZING"
    WAITING_FOR_PARTICIPANT = "WAITING_FOR_PARTICIPANT"
    ACTIVE = "ACTIVE"
    PAUSED = "PAUSED"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"
    TERMINATED = "TERMINATED"

