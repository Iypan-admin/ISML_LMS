"""
Redis-backed hot session state store with graceful no-op fallback.

Reads REDIS_URL from the environment (or constructor) and lazily connects when
the `redis` package is installed and REDIS_URL is configured. Otherwise, all
operations safely no-op without raising exceptions.
"""

import json
import logging
import os
from typing import Any, Dict, Optional

logger = logging.getLogger("speaking-agent.redis_state")


class RedisSessionStore:
    """Optional Redis hot session store with graceful no-op fallback."""

    def __init__(
        self,
        redis_url: Optional[str] = None,
        client: Optional[Any] = None,
        key_prefix: str = "speaking_agent:session:",
    ):
        env_url = os.getenv("REDIS_URL")
        resolved_url = redis_url if redis_url is not None else env_url
        self._redis_url: Optional[str] = (
            resolved_url.strip() if isinstance(resolved_url, str) and resolved_url.strip() else None
        )
        self._client: Optional[Any] = client
        self._key_prefix = key_prefix
        self._import_failed = False

    def _key(self, session_id: str) -> str:
        return f"{self._key_prefix}{session_id}"

    def _get_client(self) -> Optional[Any]:
        if self._client is not None:
            return self._client
        if not self._redis_url or self._import_failed:
            return None

        try:
            import redis  # type: ignore[import-untyped]
        except ImportError:
            self._import_failed = True
            logger.debug("redis package not installed; RedisSessionStore running in no-op mode.")
            return None

        try:
            self._client = redis.Redis.from_url(self._redis_url, decode_responses=True)
            return self._client
        except Exception as exc:
            logger.warning(f"Failed to initialize Redis client; falling back to no-op mode: {exc}")
            return None

    @property
    def is_enabled(self) -> bool:
        """Returns True if a Redis client is configured or connected."""
        return self._client is not None or (self._redis_url is not None and not self._import_failed)

    def save_session(self, session_id: str, data: dict, ttl_seconds: int = 1800) -> bool:
        """Persist session snapshot in Redis with a TTL. Returns False on no-op or error."""
        client = self._get_client()
        if client is None:
            return False

        try:
            payload = json.dumps(data, default=str)
            client.setex(self._key(session_id), ttl_seconds, payload)
            return True
        except Exception as exc:
            logger.warning(f"Failed to save session '{session_id}' to Redis: {exc}")
            return False

    def load_session(self, session_id: str) -> Optional[dict]:
        """Load session snapshot from Redis. Returns None if missing, disabled, or on error."""
        client = self._get_client()
        if client is None:
            return None

        try:
            raw = client.get(self._key(session_id))
            if raw is None:
                return None
            if isinstance(raw, bytes):
                raw = raw.decode("utf-8")
            parsed: Dict[str, Any] = json.loads(raw)
            return parsed if isinstance(parsed, dict) else None
        except Exception as exc:
            logger.warning(f"Failed to load session '{session_id}' from Redis: {exc}")
            return None

    def delete_session(self, session_id: str) -> bool:
        """Delete session snapshot from Redis. Returns False on no-op or error."""
        client = self._get_client()
        if client is None:
            return False

        try:
            client.delete(self._key(session_id))
            return True
        except Exception as exc:
            logger.warning(f"Failed to delete session '{session_id}' from Redis: {exc}")
            return False
