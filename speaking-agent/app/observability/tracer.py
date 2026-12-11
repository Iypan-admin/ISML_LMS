"""
Lightweight async distributed tracer for ISML Speaking Agent.
Provides correlation context propagation (trace_id / span_id) across async turns,
structured span completion logs, and automatic latency metric recording.
"""

import json
import logging
import re
import time
from contextlib import asynccontextmanager
from contextvars import ContextVar
from typing import Any, AsyncIterator, Dict, Mapping, Optional
from uuid import uuid4

from app.observability.metrics import metrics

logger = logging.getLogger("speaking-agent.tracer")

ctx_trace_id: ContextVar[Optional[str]] = ContextVar("ctx_trace_id", default=None)
ctx_span_id: ContextVar[Optional[str]] = ContextVar("ctx_span_id", default=None)

_TRACEPARENT_RE = re.compile(
    r"^[0-9a-fA-F]{2}-([0-9a-fA-F]{32})-[0-9a-fA-F]{16}-[0-9a-fA-F]{2}$"
)

_SPAN_METRIC_MAP: Dict[str, str] = {
    "stt": "stt",
    "stt.transcribe": "stt",
    "llm_ttft": "llm_ttft",
    "llm.generate": "llm_ttft",
    "tts": "tts",
    "tts.synthesize": "tts",
}


def extract_trace_context(headers: Optional[Mapping[str, str]] = None) -> str:
    """
    Extracts a correlation trace ID from incoming HTTP/room headers.
    Supports W3C `traceparent` and `X-Request-Id` (case-insensitive),
    falling back to a fresh `uuid4().hex` when absent or invalid.
    """
    if headers:
        normalized = {
            str(k).lower(): str(v).strip()
            for k, v in headers.items()
            if v is not None
        }
        traceparent = normalized.get("traceparent", "")
        if traceparent:
            match = _TRACEPARENT_RE.match(traceparent)
            if match and match.group(1) != "0" * 32:
                return match.group(1).lower()

        request_id = normalized.get("x-request-id", "")
        if request_id:
            return request_id

    return uuid4().hex


@asynccontextmanager
async def async_span(name: str, **attrs: Any) -> AsyncIterator[Dict[str, Any]]:
    """
    Async context manager that establishes trace/span ContextVars, measures
    elapsed `duration_ms`, emits a structured log via `speaking-agent.tracer`,
    and records latency into `metrics` when the span name matches a tracked stage.
    """
    trace_id = ctx_trace_id.get() or (str(attrs["trace_id"]) if attrs.get("trace_id") else uuid4().hex)
    parent_span_id = ctx_span_id.get()
    span_id = uuid4().hex[:16]

    trace_token = ctx_trace_id.set(trace_id)
    span_token = ctx_span_id.set(span_id)

    span_data: Dict[str, Any] = {
        "span": name,
        "trace_id": trace_id,
        "span_id": span_id,
        "parent_span_id": parent_span_id,
        "attrs": dict(attrs),
        "duration_ms": 0.0,
        "status": "ok",
    }

    t0 = time.perf_counter()
    try:
        yield span_data
    except Exception as exc:
        span_data["status"] = "error"
        span_data["error"] = f"{type(exc).__name__}: {exc}"
        raise
    finally:
        duration_ms = (time.perf_counter() - t0) * 1000.0
        span_data["duration_ms"] = round(duration_ms, 3)

        if span_data["status"] == "ok":
            metric_key = _SPAN_METRIC_MAP.get(name) or _SPAN_METRIC_MAP.get(
                str(span_data["attrs"].get("stage", ""))
            )
            if metric_key:
                metrics.record_latency(metric_key, duration_ms)

        log_payload: Dict[str, Any] = {
            "event": "span.completed",
            "span": name,
            "trace_id": trace_id,
            "span_id": span_id,
            "parent_span_id": parent_span_id,
            "duration_ms": span_data["duration_ms"],
            "status": span_data["status"],
        }
        if span_data["attrs"]:
            log_payload["attrs"] = span_data["attrs"]
        if "error" in span_data:
            log_payload["error"] = span_data["error"]

        logger.info(
            json.dumps(log_payload, default=str),
            extra={"extra": log_payload},
        )

        ctx_span_id.reset(span_token)
        ctx_trace_id.reset(trace_token)
