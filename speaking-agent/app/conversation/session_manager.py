"""
Session Manager for tracking, concurrency limiting, and lifecycle cleanup of active speaking sessions.
"""

import asyncio
import logging
from typing import Dict, Optional, List
from datetime import datetime
import threading

from app.core.exceptions import SessionLimitExceededError, SessionNotFoundError
from app.core.models import ParticipantMetadata
from app.conversation.state import ConversationSession
from app.observability.metrics import metrics

logger = logging.getLogger("speaking-agent.session_manager")


class SessionManager:
    """Manages concurrent speaking sessions on the worker node."""

    def __init__(self, max_concurrent: int = 50, session_timeout_seconds: int = 900):
        self.max_concurrent = max_concurrent
        self.session_timeout_seconds = session_timeout_seconds
        self._sessions: Dict[str, ConversationSession] = {}
        self._lock = threading.Lock()

    def create_session(self, metadata: ParticipantMetadata) -> ConversationSession:
        """Creates and registers a new speaking session, checking concurrency limits."""
        with self._lock:
            if len(self._sessions) >= self.max_concurrent:
                logger.warning(
                    f"Session limit reached ({len(self._sessions)}/{self.max_concurrent}). Rejecting new session."
                )
                raise SessionLimitExceededError(
                    f"Worker capacity exceeded. Max concurrent sessions: {self.max_concurrent}"
                )

            session = ConversationSession(session_id=metadata.session_id, metadata=metadata)
            self._sessions[metadata.session_id] = session
            metrics.record_session_start()
            logger.info(
                f"Registered speaking session '{session.session_id}' for student '{metadata.student_id}' "
                f"(Active: {len(self._sessions)}/{self.max_concurrent})"
            )
            return session

    def get_session(self, session_id: str) -> Optional[ConversationSession]:
        with self._lock:
            return self._sessions.get(session_id)

    def remove_session(self, session_id: str, success: bool = True) -> Optional[ConversationSession]:
        with self._lock:
            session = self._sessions.pop(session_id, None)
            if session:
                if success:
                    session.complete()
                else:
                    session.fail()
                metrics.record_session_end(success=success)
                logger.info(
                    f"Cleaned up session '{session_id}' (Duration: {session.duration_seconds:.1f}s, "
                    f"Turns: {len(session.turns)}, Remaining Active: {len(self._sessions)})"
                )
            return session

    def active_count(self) -> int:
        with self._lock:
            return len(self._sessions)

    def reap_stale_sessions(self, max_idle_seconds: int = 120) -> List[str]:
        """Reaps sessions that have been idle past max_idle_seconds or total duration."""
        now = datetime.utcnow()
        stale_ids = []

        with self._lock:
            for sid, s in list(self._sessions.items()):
                idle_sec = (now - s.last_activity_at).total_seconds()
                total_sec = s.duration_seconds
                if idle_sec > max_idle_seconds or total_sec > self.session_timeout_seconds:
                    stale_ids.append(sid)

        for sid in stale_ids:
            logger.warning(f"Reaping stale session: '{sid}'")
            self.remove_session(sid, success=False)

        return stale_ids

