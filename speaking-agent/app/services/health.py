"""
Operational health and readiness check service for container probes and load balancers.
"""

from typing import Dict, Any
from app.config.settings import Settings, get_settings
from app.conversation.session_manager import SessionManager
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
        }

