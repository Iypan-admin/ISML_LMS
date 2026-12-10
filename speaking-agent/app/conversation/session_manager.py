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
from app.conversation.redis_state import RedisSessionStore
from app.observability.metrics import metrics

logger = logging.getLogger("speaking-agent.session_manager")


class SessionManager:
    """Manages concurrent speaking sessions on the worker node."""

    def __init__(
        self,
        max_concurrent: int = 50,
        session_timeout_seconds: int = 900,
        redis_store: Optional[RedisSessionStore] = None,
    ):
        self.max_concurrent = max_concurrent
        self.session_timeout_seconds = session_timeout_seconds
        self.redis_store = redis_store if redis_store is not None else RedisSessionStore()
        self._sessions: Dict[str, ConversationSession] = {}
        self._lock = threading.Lock()

    @staticmethod
    def _build_snapshot(session: ConversationSession) -> dict:
        lang = session.metadata.language
        level = session.metadata.level
        return {
            "session_id": session.session_id,
            "tenant_id": session.metadata.tenant_id,
            "student_id": session.metadata.student_id,
            "language": lang.value if hasattr(lang, "value") else str(lang),
            "proficiency_level": level.value if hasattr(level, "value") else str(level),
            "turn_count": len(session.turns),
        }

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
            snapshot = self._build_snapshot(session)
            metrics.record_session_start()
            logger.info(
                f"Registered speaking session '{session.session_id}' for student '{metadata.student_id}' "
                f"(Active: {len(self._sessions)}/{self.max_concurrent})"
            )
        self.redis_store.save_session(session.session_id, snapshot)
        return session

    def sync_session(self, session_id: str) -> bool:
        """Snapshots and syncs an active session's state to Redis."""
        with self._lock:
            session = self._sessions.get(session_id)
            if session is None:
                return False
            snapshot = self._build_snapshot(session)
        return self.redis_store.save_session(session_id, snapshot)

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
        if session:
            self.redis_store.delete_session(session_id)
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

