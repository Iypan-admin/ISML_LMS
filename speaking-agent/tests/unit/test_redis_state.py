"""
Unit tests for RedisSessionStore and SessionManager Redis hot-state integration.
"""

import json
import sys
import types
from unittest.mock import MagicMock

import pytest

from app.conversation.redis_state import RedisSessionStore
from app.conversation.session_manager import SessionManager
from app.core.models import (
    ParticipantMetadata,
    ProficiencyLevel,
    TargetLanguage,
)


class InMemoryMockRedis:
    """Simple in-memory mock implementing setex, get, and delete."""

    def __init__(self):
        self.data = {}
        self.ttls = {}

    def setex(self, key: str, ttl: int, value: str) -> bool:
        self.data[key] = value
        self.ttls[key] = ttl
        return True

    def get(self, key: str):
        return self.data.get(key)

    def delete(self, key: str) -> int:
        existed = 1 if key in self.data else 0
        self.data.pop(key, None)
        self.ttls.pop(key, None)
        return existed


def test_redis_store_save_load_delete_with_ttl():
    mock_client = InMemoryMockRedis()
    store = RedisSessionStore(client=mock_client)

    payload = {
        "session_id": "sess_1",
        "tenant_id": "tenant_a",
        "student_id": "stu_1",
        "language": "fr",
        "proficiency_level": "A2",
        "turn_count": 3,
    }

    assert store.save_session("sess_1", payload, ttl_seconds=600) is True
    assert mock_client.ttls["speaking_agent:session:sess_1"] == 600
    assert json.loads(mock_client.data["speaking_agent:session:sess_1"]) == payload

    loaded = store.load_session("sess_1")
    assert loaded == payload

    assert store.delete_session("sess_1") is True
    assert store.load_session("sess_1") is None


def test_redis_store_default_ttl_and_bytes_decoding():
    mock_client = MagicMock()
    mock_client.get.return_value = b'{"session_id": "sess_bytes", "turn_count": 1}'
    store = RedisSessionStore(client=mock_client)

    assert store.save_session("sess_bytes", {"session_id": "sess_bytes"}) is True
    mock_client.setex.assert_called_once()
    args, _ = mock_client.setex.call_args
    assert args[0] == "speaking_agent:session:sess_bytes"
    assert args[1] == 1800

    loaded = store.load_session("sess_bytes")
    assert loaded == {"session_id": "sess_bytes", "turn_count": 1}


def test_redis_store_noop_when_redis_url_unset(monkeypatch):
    monkeypatch.delenv("REDIS_URL", raising=False)
    store = RedisSessionStore()

    assert store.is_enabled is False
    assert store.save_session("sess_noop", {"a": 1}) is False
    assert store.load_session("sess_noop") is None
    assert store.delete_session("sess_noop") is False


def test_redis_store_lazy_connect_from_env(monkeypatch):
    mock_client = InMemoryMockRedis()
    fake_redis_module = types.SimpleNamespace(
        Redis=types.SimpleNamespace(from_url=MagicMock(return_value=mock_client))
    )
    monkeypatch.setitem(sys.modules, "redis", fake_redis_module)
    monkeypatch.setenv("REDIS_URL", "redis://localhost:6379/0")

    store = RedisSessionStore()
    # Lazy: from_url is not called until first operation
    fake_redis_module.Redis.from_url.assert_not_called()

    assert store.save_session("sess_lazy", {"turn_count": 0}) is True
    fake_redis_module.Redis.from_url.assert_called_once_with(
        "redis://localhost:6379/0", decode_responses=True
    )
    assert store.load_session("sess_lazy") == {"turn_count": 0}


def test_redis_store_graceful_fallback_when_redis_raises():
    failing_client = MagicMock()
    failing_client.setex.side_effect = ConnectionError("Redis unavailable")
    failing_client.get.side_effect = TimeoutError("Redis timeout")
    failing_client.delete.side_effect = RuntimeError("Redis error")

    store = RedisSessionStore(client=failing_client)

    assert store.save_session("sess_err", {"turn_count": 2}) is False
    assert store.load_session("sess_err") is None
    assert store.delete_session("sess_err") is False


def test_session_manager_redis_lifecycle():
    mock_client = InMemoryMockRedis()
    store = RedisSessionStore(client=mock_client)
    manager = SessionManager(max_concurrent=5, session_timeout_seconds=300, redis_store=store)

    meta = ParticipantMetadata(
        student_id="student_42",
        tenant_id="tenant_isml",
        session_id="sess_42",
        language=TargetLanguage.SPANISH,
        level=ProficiencyLevel.B2,
    )

    session = manager.create_session(meta)
    snapshot = store.load_session("sess_42")
    assert snapshot == {
        "session_id": "sess_42",
        "tenant_id": "tenant_isml",
        "student_id": "student_42",
        "language": "es",
        "proficiency_level": "B2",
        "turn_count": 0,
    }

    session.add_turn("student", "Hola")
    session.add_turn("agent", "¡Hola! ¿Cómo estás?")
    assert manager.sync_session("sess_42") is True
    assert store.load_session("sess_42")["turn_count"] == 2

    assert manager.sync_session("nonexistent_session") is False

    manager.remove_session("sess_42")
    assert store.load_session("sess_42") is None


def test_session_manager_default_noop_store(monkeypatch):
    monkeypatch.delenv("REDIS_URL", raising=False)
    manager = SessionManager(max_concurrent=5)
    meta = ParticipantMetadata(
        student_id="student_noop",
        tenant_id="tenant_isml",
        session_id="sess_noop_mgr",
    )

    session = manager.create_session(meta)
    session.add_turn("student", "Hello")
    assert manager.sync_session("sess_noop_mgr") is False
    assert manager.remove_session("sess_noop_mgr") is session
