"""
Operational health and readiness check service for container probes and load balancers.
"""

from typing import Dict, Any
from app.config.settings import Settings, get_settings
from app.conversation.session_manager import SessionManager
from app.evaluation.golden_eval import live_eval_tracker
from app.observability.metrics import metrics


class HealthService:
    """Provides system diagnostics and readiness states."""

    def __init__(self, settings: Settings, session_manager: SessionManager):
        self.settings = settings
        self.session_manager = session_manager

    def get_health_status(self) -> Dict[str, Any]:
        """Returns service status and capacity metrics."""
        active = self.session_manager.active_count()
        capacity = self.settings.MAX_CONCURRENT_SESSIONS
        is_saturated = active >= capacity

        status = "degraded" if is_saturated else "healthy"

        return {
            "status": status,
            "service": "speaking-agent",
            "version": "1.0.0",
            "environment": self.settings.ENVIRONMENT.value,
            "sessions": {
                "active": active,
                "max_capacity": capacity,
                "saturation_pct": round((active / capacity) * 100, 1),
            },
            "livekit": {
                "configured": bool(self.settings.LIVEKIT_URL),
                "host": self.settings.LIVEKIT_URL.split("//")[-1].split(":")[0],
            },
            "metrics": metrics.get_summary(),
            "evaluation": live_eval_tracker.get_summary(),
        }

    def get_prometheus_metrics(self) -> str:
        """Exports operational counters and latency gauges in Prometheus text exposition format."""
        active = self.session_manager.active_count()
        summary = metrics.get_summary()
        errors = summary.get("error_counts", {})
        latencies = summary.get("avg_latencies_ms", {})
        eval_summary = live_eval_tracker.get_summary()

        lines = [
            "# HELP speaking_agent_active_sessions Number of currently active speaking sessions",
            "# TYPE speaking_agent_active_sessions gauge",
            f"speaking_agent_active_sessions {active}",
            "# HELP speaking_agent_sessions_started_total Total number of speaking sessions started",
            "# TYPE speaking_agent_sessions_started_total counter",
            f"speaking_agent_sessions_started_total {summary.get('total_sessions_started', 0)}",
            "# HELP speaking_agent_audio_turns_total Total number of audio turns processed",
            "# TYPE speaking_agent_audio_turns_total counter",
            f"speaking_agent_audio_turns_total {summary.get('total_audio_turns', 0)}",
            "# HELP speaking_agent_provider_errors_total Total provider errors by provider",
            "# TYPE speaking_agent_provider_errors_total counter",
            f'speaking_agent_provider_errors_total{{provider="stt"}} {errors.get("stt", 0)}',
            f'speaking_agent_provider_errors_total{{provider="llm"}} {errors.get("llm", 0)}',
            f'speaking_agent_provider_errors_total{{provider="tts"}} {errors.get("tts", 0)}',
            "# HELP speaking_agent_avg_latency_ms Average latency in milliseconds by pipeline stage",
            "# TYPE speaking_agent_avg_latency_ms gauge",
            f'speaking_agent_avg_latency_ms{{stage="stt"}} {latencies.get("stt", 0.0)}',
            f'speaking_agent_avg_latency_ms{{stage="llm_ttft"}} {latencies.get("llm_ttft", 0.0)}',
            f'speaking_agent_avg_latency_ms{{stage="tts"}} {latencies.get("tts", 0.0)}',
            "# HELP speaking_agent_prod_eval_accuracy_pct Rolling accuracy percentage of live speaking turn evaluations",
            "# TYPE speaking_agent_prod_eval_accuracy_pct gauge",
            f"speaking_agent_prod_eval_accuracy_pct {eval_summary.get('accuracy_pct', 100.0)}",
        ]
        return "\n".join(lines) + "\n"

