"""
Lightweight operational metrics collector for ISML Speaking Agent.
Tracks active sessions, turnaround latencies, and provider errors.
"""

import time
from typing import Dict, Any
from dataclasses import dataclass, field
import threading


@dataclass
class MetricRegistry:
    """In-memory operational metric counters and latency trackers."""
    active_sessions: int = 0
    total_sessions_started: int = 0
    total_sessions_completed: int = 0
    total_sessions_failed: int = 0
    total_audio_turns: int = 0
    total_stt_errors: int = 0
    total_llm_errors: int = 0
    total_tts_errors: int = 0
    recent_latencies_ms: Dict[str, list] = field(default_factory=lambda: {
        "stt": [],
        "llm_ttft": [],
        "tts": [],
    })
    _lock: threading.Lock = field(default_factory=threading.Lock)

    def record_session_start(self) -> None:
        with self._lock:
            self.active_sessions += 1
            self.total_sessions_started += 1

    def record_session_end(self, success: bool = True) -> None:
        with self._lock:
            if self.active_sessions > 0:
                self.active_sessions -= 1
            if success:
                self.total_sessions_completed += 1
            else:
                self.total_sessions_failed += 1

    def record_turn(self) -> None:
        with self._lock:
            self.total_audio_turns += 1

    def record_latency(self, metric_type: str, latency_ms: float) -> None:
        with self._lock:
            if metric_type in self.recent_latencies_ms:
                buffer = self.recent_latencies_ms[metric_type]
                buffer.append(latency_ms)
                if len(buffer) > 100:
                    buffer.pop(0)

    def record_error(self, provider_type: str) -> None:
        with self._lock:
            pt = provider_type.upper()
            if pt == "STT":
                self.total_stt_errors += 1
            elif pt == "LLM":
                self.total_llm_errors += 1
            elif pt == "TTS":
                self.total_tts_errors += 1

    def get_summary(self) -> Dict[str, Any]:
        with self._lock:
            avg_stt = sum(self.recent_latencies_ms["stt"]) / max(len(self.recent_latencies_ms["stt"]), 1)
            avg_llm = sum(self.recent_latencies_ms["llm_ttft"]) / max(len(self.recent_latencies_ms["llm_ttft"]), 1)
            avg_tts = sum(self.recent_latencies_ms["tts"]) / max(len(self.recent_latencies_ms["tts"]), 1)

            return {
                "active_sessions": self.active_sessions,
                "total_sessions_started": self.total_sessions_started,
                "total_sessions_completed": self.total_sessions_completed,
                "total_sessions_failed": self.total_sessions_failed,
                "total_audio_turns": self.total_audio_turns,
                "error_counts": {
                    "stt": self.total_stt_errors,
                    "llm": self.total_llm_errors,
                    "tts": self.total_tts_errors,
                },
                "avg_latencies_ms": {
                    "stt": round(avg_stt, 1),
                    "llm_ttft": round(avg_llm, 1),
                    "tts": round(avg_tts, 1),
                }
            }


# Singleton registry
metrics = MetricRegistry()

