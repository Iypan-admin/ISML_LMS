"""
Unit tests for Sprint 3 distributed tracing (tracer.py), Prometheus metrics export
(HealthService.get_prometheus_metrics), and ConversationOrchestrator span instrumentation.
"""

from __future__ import annotations

import asyncio
import json
import logging
import re

import pytest

from app.config.settings import Settings
from app.conversation.orchestrator import ConversationOrchestrator
from app.conversation.session_manager import SessionManager
from app.conversation.state import ConversationSession
from app.core.models import ParticipantMetadata, ProficiencyLevel, TargetLanguage
from app.observability.metrics import metrics
from app.observability.tracer import async_span, ctx_span_id, ctx_trace_id, extract_trace_context
from app.providers.llm.mock_provider import MockLLMProvider
from app.providers.tts.mock_provider import MockTTSProvider
from app.services.health import HealthService


@pytest.fixture
def isolated_metrics():
    """Snapshots and restores the global MetricRegistry around tests that mutate it."""
    snapshot = (
        metrics.active_sessions,
        metrics.total_sessions_started,
        metrics.total_sessions_completed,
        metrics.total_sessions_failed,
        metrics.total_audio_turns,
        metrics.total_stt_errors,
        metrics.total_llm_errors,
        metrics.total_tts_errors,
        {k: list(v) for k, v in metrics.recent_latencies_ms.items()},
    )
    with metrics._lock:
        metrics.active_sessions = 0
        metrics.total_sessions_started = 0
        metrics.total_sessions_completed = 0
        metrics.total_sessions_failed = 0
        metrics.total_audio_turns = 0
        metrics.total_stt_errors = 0
        metrics.total_llm_errors = 0
        metrics.total_tts_errors = 0
        metrics.recent_latencies_ms = {"stt": [], "llm_ttft": [], "tts": []}
    try:
        yield metrics
    finally:
        with metrics._lock:
            (
                metrics.active_sessions,
                metrics.total_sessions_started,
                metrics.total_sessions_completed,
                metrics.total_sessions_failed,
                metrics.total_audio_turns,
                metrics.total_stt_errors,
                metrics.total_llm_errors,
                metrics.total_tts_errors,
                metrics.recent_latencies_ms,
            ) = snapshot


def test_extract_trace_context_parses_headers_and_falls_back():
    # 1. X-Request-Id (case-insensitive)
    assert extract_trace_context({"X-Request-Id": "req-abc-123"}) == "req-abc-123"
    assert extract_trace_context({"x-request-id": "  req-lower-456  "}) == "req-lower-456"

    # 2. W3C traceparent takes precedence when valid
    tp = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01"
    assert (
        extract_trace_context({"traceparent": tp, "X-Request-Id": "fallback-req"})
        == "4bf92f3577b34da6a3ce929d0e0e4736"
    )

    # 3. Invalid or all-zero traceparent falls back to X-Request-Id, then uuid4().hex
    bad_tp = "00-00000000000000000000000000000000-00f067aa0ba902b7-01"
    assert extract_trace_context({"traceparent": bad_tp, "X-Request-Id": "req-ok"}) == "req-ok"

    generated = extract_trace_context({})
    assert re.fullmatch(r"[0-9a-f]{32}", generated) is not None
    assert extract_trace_context(None) != generated


@pytest.mark.asyncio
async def test_async_span_duration_and_nested_trace_id_preservation(caplog, isolated_metrics):
    caplog.set_level(logging.INFO, logger="speaking-agent.tracer")

    assert ctx_trace_id.get() is None
    assert ctx_span_id.get() is None

    async with async_span("turn.root", session_id="sess_1") as outer_span:
        outer_trace = ctx_trace_id.get()
        outer_span_id = ctx_span_id.get()
        assert outer_trace is not None
        assert outer_span_id is not None
        assert outer_span["trace_id"] == outer_trace
        assert outer_span["span_id"] == outer_span_id

        async with async_span("llm_ttft", provider="mock") as inner_span:
            await asyncio.sleep(0.015)
            # Trace ID is preserved across nested spans; span ID is distinct
            assert ctx_trace_id.get() == outer_trace
            assert ctx_span_id.get() == inner_span["span_id"]
            assert inner_span["span_id"] != outer_span_id
            assert inner_span["parent_span_id"] == outer_span_id

        # Exiting inner span restores outer span_id while preserving trace_id
        assert ctx_trace_id.get() == outer_trace
        assert ctx_span_id.get() == outer_span_id
        assert inner_span["duration_ms"] >= 10.0

    # Exiting outer span resets context vars cleanly
    assert ctx_trace_id.get() is None
    assert ctx_span_id.get() is None
    assert outer_span["duration_ms"] >= inner_span["duration_ms"]

    # Matching span name ("llm_ttft") recorded latency; non-matching ("turn.root") did not
    assert len(isolated_metrics.recent_latencies_ms["llm_ttft"]) == 1
    assert isolated_metrics.recent_latencies_ms["llm_ttft"][0] >= 10.0
    assert isolated_metrics.recent_latencies_ms["tts"] == []

    # Structured logs emitted via speaking-agent.tracer
    tracer_records = [r for r in caplog.records if r.name == "speaking-agent.tracer"]
    assert len(tracer_records) == 2
    parsed = [json.loads(r.message) for r in tracer_records]
    assert parsed[0]["span"] == "llm_ttft"
    assert parsed[0]["trace_id"] == outer_trace
    assert parsed[0]["status"] == "ok"
    assert parsed[0]["attrs"] == {"provider": "mock"}
    assert parsed[1]["span"] == "turn.root"
    assert parsed[1]["trace_id"] == outer_trace


@pytest.mark.asyncio
async def test_async_span_error_status_does_not_record_latency(caplog, isolated_metrics):
    caplog.set_level(logging.INFO, logger="speaking-agent.tracer")

    with pytest.raises(RuntimeError, match="boom"):
        async with async_span("tts", provider="failing"):
            raise RuntimeError("boom")

    assert ctx_trace_id.get() is None
    assert ctx_span_id.get() is None
    assert isolated_metrics.recent_latencies_ms["tts"] == []

    tracer_records = [r for r in caplog.records if r.name == "speaking-agent.tracer"]
    assert len(tracer_records) == 1
    payload = json.loads(tracer_records[0].message)
    assert payload["span"] == "tts"
    assert payload["status"] == "error"
    assert "RuntimeError: boom" in payload["error"]


def test_health_service_prometheus_metrics_export(isolated_metrics):
    settings = Settings(
        LIVEKIT_URL="wss://example.livekit.cloud",
        LIVEKIT_API_KEY="devkey",
        LIVEKIT_API_SECRET="devsecret_1234567890",
        MAX_CONCURRENT_SESSIONS=10,
    )
    session_manager = SessionManager(max_concurrent=10)
    meta = ParticipantMetadata(
        student_id="stu_1",
        tenant_id="ten_1",
        session_id="sess_prom_1",
    )
    session_manager.create_session(meta)
    isolated_metrics.record_turn()
    isolated_metrics.record_turn()
    isolated_metrics.record_error("STT")
    isolated_metrics.record_error("LLM")
    isolated_metrics.record_error("LLM")
    isolated_metrics.record_error("TTS")
    isolated_metrics.record_latency("stt", 120.0)
    isolated_metrics.record_latency("llm_ttft", 250.0)
    isolated_metrics.record_latency("tts", 80.0)

    health_service = HealthService(settings=settings, session_manager=session_manager)

    # Existing get_health_status() remains intact
    health_status = health_service.get_health_status()
    assert health_status["status"] == "healthy"
    assert health_status["sessions"]["active"] == 1
    assert health_status["metrics"]["total_audio_turns"] == 2

    # Prometheus text exposition format
    prom = health_service.get_prometheus_metrics()
    assert "speaking_agent_active_sessions 1" in prom
    assert "speaking_agent_sessions_started_total 1" in prom
    assert "speaking_agent_audio_turns_total 2" in prom
    assert 'speaking_agent_provider_errors_total{provider="stt"} 1' in prom
    assert 'speaking_agent_provider_errors_total{provider="llm"} 2' in prom
    assert 'speaking_agent_provider_errors_total{provider="tts"} 1' in prom
    assert 'speaking_agent_avg_latency_ms{stage="stt"} 120.0' in prom
    assert 'speaking_agent_avg_latency_ms{stage="llm_ttft"} 250.0' in prom
    assert 'speaking_agent_avg_latency_ms{stage="tts"} 80.0' in prom


@pytest.mark.asyncio
async def test_orchestrator_wraps_speech_and_stream_with_spans(caplog, isolated_metrics):
    caplog.set_level(logging.INFO, logger="speaking-agent.tracer")

    orchestrator = ConversationOrchestrator(
        llm_provider=MockLLMProvider(),
        tts_provider=MockTTSProvider(),
    )
    meta = ParticipantMetadata(
        student_id="stu_orch",
        tenant_id="ten_orch",
        session_id="sess_orch_span",
        language=TargetLanguage.ENGLISH,
        level=ProficiencyLevel.B1,
    )
    session = ConversationSession(session_id="sess_orch_span", metadata=meta)
    session.system_prompt = "You are a helpful speaking coach."

    token = ctx_trace_id.set("trace-from-request-123")
    try:
        ai_text, ai_audio = await orchestrator.process_student_speech(session, "Hello!")
        assert len(ai_text) > 0
        assert len(ai_audio) > 0

        streamed = []
        async for tok in orchestrator.stream_student_speech(session, "How are you?"):
            streamed.append(tok)
        assert len(streamed) > 0
    finally:
        ctx_trace_id.reset(token)

    tracer_records = [
        json.loads(r.message)
        for r in caplog.records
        if r.name == "speaking-agent.tracer"
    ]
    span_names = [r["span"] for r in tracer_records]
    assert "llm_ttft" in span_names
    assert "tts" in span_names
    assert "orchestrator.process_student_speech" in span_names
    assert "llm.stream" in span_names
    assert "orchestrator.stream_student_speech" in span_names
    assert all(r["trace_id"] == "trace-from-request-123" for r in tracer_records)
    assert len(isolated_metrics.recent_latencies_ms["llm_ttft"]) == 2
    assert len(isolated_metrics.recent_latencies_ms["tts"]) == 1
