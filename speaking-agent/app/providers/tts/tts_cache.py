"""
Bounded LRU + optional Redis TTS phrase cache for low-latency spoken feedback.

Caches synthesized audio bytes for short phrases keyed by SHA-256 of
(provider, voice, language, normalized_text). Uses an in-memory OrderedDict LRU
with TTL expiration and optionally persists base64-encoded audio in Redis when
REDIS_URL and the `redis` package are available, falling back gracefully to
LRU-only operation on any import, configuration, or connection failure.
"""

from __future__ import annotations

import base64
from collections import OrderedDict
from enum import Enum
import hashlib
import json
import logging
import os
import threading
import time
from typing import Any, Callable, Dict, Mapping, Optional, Sequence, Tuple, Union

logger = logging.getLogger("speaking-agent.tts_cache")

KeyParts = Union[Tuple[Any, Any, Any, Any], Sequence[Any], Mapping[str, Any]]


def _normalize_part(value: Any) -> str:
    if isinstance(value, Enum):
        value = value.value
    return str(value or "").strip().lower()


def _normalize_text(text: Any) -> str:
    return " ".join(str(text or "").strip().split()).lower()


class TtsPhraseCache:
    """
    Two-tier TTS audio phrase cache:
    1. Bounded in-memory LRU cache (OrderedDict) with TTL eviction.
    2. Optional Redis persistence storing base64-encoded audio with TTL.
    """

    def __init__(
        self,
        max_entries: int = 256,
        ttl_seconds: float = 86400.0,
        redis_url: Optional[str] = None,
        client: Optional[Any] = None,
        key_prefix: str = "speaking_agent:tts_cache:",
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        if max_entries < 1:
            raise ValueError("max_entries must be >= 1")
        if ttl_seconds <= 0:
            raise ValueError("ttl_seconds must be > 0")

        self.max_entries = max_entries
        self.ttl_seconds = float(ttl_seconds)

        env_url = os.getenv("REDIS_URL")
        resolved_url = redis_url if redis_url is not None else env_url
        self._redis_url: Optional[str] = (
            resolved_url.strip() if isinstance(resolved_url, str) and resolved_url.strip() else None
        )
        self._client: Optional[Any] = client
        self._key_prefix = key_prefix
        self._clock = clock
        self._import_failed = False

        self._lock = threading.RLock()
        self._entries: OrderedDict[str, Tuple[bytes, float]] = OrderedDict()

        self._hits = 0
        self._misses = 0
        self._memory_hits = 0
        self._redis_hits = 0
        self._puts = 0
        self._evictions = 0
        self._redis_errors = 0

    @property
    def is_redis_enabled(self) -> bool:
        """Returns True if a Redis client is injected, connected, or lazily configurable."""
        return self._client is not None or (self._redis_url is not None and not self._import_failed)

    def _redis_key(self, digest: str) -> str:
        return f"{self._key_prefix}{digest}"

    def _get_client(self) -> Optional[Any]:
        if self._client is not None:
            return self._client
        if not self._redis_url or self._import_failed:
            return None

        try:
            import redis  # type: ignore[import-untyped]
        except ImportError:
            self._import_failed = True
            logger.debug("redis package not installed; TtsPhraseCache running in LRU-only mode.")
            return None

        try:
            self._client = redis.Redis.from_url(self._redis_url, decode_responses=True)
            return self._client
        except Exception as exc:
            logger.warning(f"Failed to initialize Redis client for TTS cache; using LRU-only mode: {exc}")
            return None

    @staticmethod
    def _extract_key_parts(key_parts: KeyParts) -> Tuple[str, str, str, str]:
        if isinstance(key_parts, Mapping):
            provider = key_parts.get("provider", "")
            voice = key_parts.get("voice", "")
            language = key_parts.get("language", "")
            text = key_parts.get("normalized_text", key_parts.get("text", ""))
        elif isinstance(key_parts, Sequence) and not isinstance(key_parts, (str, bytes)) and len(key_parts) == 4:
            provider, voice, language, text = key_parts
        else:
            raise ValueError(
                "key_parts must be a 4-tuple (provider, voice, language, text) or a mapping"
            )

        return (
            _normalize_part(provider),
            _normalize_part(voice),
            _normalize_part(language),
            _normalize_text(text),
        )

    def build_key(self, key_parts: KeyParts) -> str:
        """Computes the deterministic SHA-256 hex digest for (provider, voice, language, normalized_text)."""
        normalized = self._extract_key_parts(key_parts)
        payload = json.dumps(normalized, ensure_ascii=False, separators=(",", ":"))
        return hashlib.sha256(payload.encode("utf-8")).hexdigest()

    def _purge_expired_locked(self, now: float) -> None:
        expired_keys = [k for k, (_, expires_at) in self._entries.items() if now >= expires_at]
        for k in expired_keys:
            del self._entries[k]

    def _put_memory_locked(self, digest: str, audio_bytes: bytes) -> None:
        now = self._clock()
        expires_at = now + self.ttl_seconds

        if digest in self._entries:
            self._entries[digest] = (audio_bytes, expires_at)
            self._entries.move_to_end(digest)
            return

        self._purge_expired_locked(now)
        while len(self._entries) >= self.max_entries:
            self._entries.popitem(last=False)
            self._evictions += 1

        self._entries[digest] = (audio_bytes, expires_at)

    def get_audio(self, key_parts: KeyParts) -> Optional[bytes]:
        """Retrieve cached audio bytes from in-memory LRU or Redis, returning None on miss."""
        digest = self.build_key(key_parts)

        with self._lock:
            entry = self._entries.get(digest)
            if entry is not None:
                audio_bytes, expires_at = entry
                if self._clock() >= expires_at:
                    del self._entries[digest]
                else:
                    self._entries.move_to_end(digest)
                    self._hits += 1
                    self._memory_hits += 1
                    return audio_bytes

        client = self._get_client()
        if client is not None:
            try:
                raw = client.get(self._redis_key(digest))
                if raw is not None:
                    if isinstance(raw, bytes):
                        raw = raw.decode("utf-8")
                    audio_bytes = base64.b64decode(raw.encode("ascii"), validate=True)
                    with self._lock:
                        self._put_memory_locked(digest, audio_bytes)
                        self._hits += 1
                        self._redis_hits += 1
                    return audio_bytes
            except Exception as exc:
                logger.warning(f"TTS cache Redis read failed; falling back to LRU miss: {exc}")
                with self._lock:
                    self._redis_errors += 1

        with self._lock:
            self._misses += 1
        return None

    def put_audio(self, key_parts: KeyParts, audio_bytes: bytes) -> None:
        """Store audio bytes in bounded in-memory LRU and optionally in Redis as base64."""
        if not audio_bytes:
            return

        payload = bytes(audio_bytes)
        digest = self.build_key(key_parts)

        with self._lock:
            self._put_memory_locked(digest, payload)
            self._puts += 1

        client = self._get_client()
        if client is not None:
            try:
                encoded = base64.b64encode(payload).decode("ascii")
                ttl_int = max(1, int(self.ttl_seconds))
                client.setex(self._redis_key(digest), ttl_int, encoded)
            except Exception as exc:
                logger.warning(f"TTS cache Redis write failed; keeping in-memory LRU entry: {exc}")
                with self._lock:
                    self._redis_errors += 1

    def clear(self) -> None:
        """Clears all in-memory LRU entries."""
        with self._lock:
            self._entries.clear()

    def stats(self) -> Dict[str, Any]:
        """Returns cache utilization and hit/miss statistics."""
        with self._lock:
            self._purge_expired_locked(self._clock())
            total = self._hits + self._misses
            return {
                "entries": len(self._entries),
                "max_entries": self.max_entries,
                "ttl_seconds": self.ttl_seconds,
                "hits": self._hits,
                "misses": self._misses,
                "memory_hits": self._memory_hits,
                "redis_hits": self._redis_hits,
                "puts": self._puts,
                "evictions": self._evictions,
                "redis_errors": self._redis_errors,
                "hit_rate": round(self._hits / total, 4) if total > 0 else 0.0,
                "redis_enabled": self.is_redis_enabled,
            }
