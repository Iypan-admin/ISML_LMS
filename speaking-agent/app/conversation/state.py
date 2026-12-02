"""
Conversation state container and bounded memory manager for an active speaking session.
Enforces sliding-window context retention (last 10 turns) with automatic rolling summary
to avoid memory bloat and LLM token inflation during long speaking sessions.
"""

from typing import List, Dict, Any, Optional
from datetime import datetime
from app.core.models import (
    ParticipantMetadata,
    SessionStateEnum,
    AudioTurn,
    TargetLanguage,
    ProficiencyLevel,
)


class ConversationSession:
    """Represents a live speaking session with bounded memory and turn history."""

    def __init__(
        self,
        session_id: str,
        metadata: ParticipantMetadata,
        max_history_turns: int = 10,
    ):
        self.session_id = session_id
        self.metadata = metadata
        self.state: SessionStateEnum = SessionStateEnum.INITIALIZING
        self.created_at: datetime = datetime.utcnow()
        self.started_at: Optional[datetime] = None
        self.ended_at: Optional[datetime] = None
        
        # Complete session transcript log (persisted for post-session analytics/evaluation)
        self.turns: List[AudioTurn] = []
        
        # Sliding-window LLM message history (bounded to max_history_turns)
        self.llm_history: List[Dict[str, str]] = []
        self.max_history_turns: int = max_history_turns
        
        # Compressed rolling summary of older turns that slid out of the active window
        self.rolling_summary: Optional[str] = None
        
        self.last_activity_at: datetime = datetime.utcnow()
        self.system_prompt: str = ""

    def start(self) -> None:
        self.state = SessionStateEnum.ACTIVE
        self.started_at = datetime.utcnow()
        self.touch()

    def touch(self) -> None:
        self.last_activity_at = datetime.utcnow()

    def add_turn(
        self,
        speaker: str,
        text: str,
        duration: float = 0.0,
        latency_ms: float = 0.0,
    ) -> AudioTurn:
        """
        Records a conversation turn.
        Maintains complete turns log while bounding active LLM history to sliding window.
        Oldest turns are compressed into a persistent rolling summary.
        """
        turn = AudioTurn(
            turn_id=f"turn_{len(self.turns) + 1}",
            speaker=speaker,
            transcription=text,
            audio_duration_seconds=duration,
            latency_ms=latency_ms,
            timestamp=datetime.utcnow(),
        )
        self.turns.append(turn)

        # Append to active LLM history
        role = "user" if speaker == "student" else "assistant"
        self.llm_history.append({"role": role, "content": text})

        # Evict and compress into rolling summary if window size exceeded
        if len(self.llm_history) > self.max_history_turns:
            evicted = self.llm_history.pop(0)
            self._update_rolling_summary(evicted)

        self.touch()
        return turn

    def _update_rolling_summary(self, evicted_message: Dict[str, str]) -> None:
        """
        Compresses an evicted conversation turn into the rolling summary.
        Keeps key pedagogical topics and corrections available without token explosion.
        """
        role_label = "Student" if evicted_message["role"] == "user" else "Coach"
        snippet = evicted_message["content"].replace("\n", " ")
        if len(snippet) > 80:
            snippet = snippet[:77] + "..."

        bullet = f"- {role_label}: {snippet}"

        if not self.rolling_summary:
            self.rolling_summary = f"Summary of earlier conversation:\n{bullet}"
        else:
            lines = self.rolling_summary.split("\n")
            # Cap summary at 8 recent key points to prevent summary bloat
            if len(lines) > 8:
                lines = [lines[0]] + lines[-7:]
            lines.append(bullet)
            self.rolling_summary = "\n".join(lines)

    def get_llm_context_messages(self) -> List[Dict[str, str]]:
        """
        Assembles the complete context payload for LLM invocation:
        1. System prompt (pedagogy, CEFR/JLPT rules, anti-injection).
        2. Rolling summary of earlier discussion (if turns have exceeded window).
        3. Bounded sliding window of recent conversational turns.
        """
        messages: List[Dict[str, str]] = []

        if self.system_prompt:
            messages.append({"role": "system", "content": self.system_prompt})

        if self.rolling_summary:
            messages.append({
                "role": "system",
                "content": f"[EARLIER CONVERSATION TOPICS & CONTEXT]\n{self.rolling_summary}",
            })

        messages.extend(self.llm_history)
        return messages

    def complete(self) -> None:
        self.state = SessionStateEnum.COMPLETED
        self.ended_at = datetime.utcnow()

    def fail(self, reason: str = "") -> None:
        self.state = SessionStateEnum.FAILED
        self.ended_at = datetime.utcnow()

    @property
    def duration_seconds(self) -> float:
        end = self.ended_at or datetime.utcnow()
        start = self.started_at or self.created_at
        return (end - start).total_seconds()
