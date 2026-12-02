"""
Structured, correlation-aware logging for ISML Speaking Agent.
Includes correlation context (tenant_id, student_id, session_id) and automatic sensitive data redaction.
"""

import sys
import json
import logging
from typing import Optional, Dict, Any
from contextvars import ContextVar
from datetime import datetime

from app.security.redaction import SensitiveDataFilter

# Thread-safe / async-safe correlation context variables
ctx_session_id: ContextVar[Optional[str]] = ContextVar("ctx_session_id", default=None)
ctx_student_id: ContextVar[Optional[str]] = ContextVar("ctx_student_id", default=None)
ctx_tenant_id: ContextVar[Optional[str]] = ContextVar("ctx_tenant_id", default=None)


class JSONFormatter(logging.Formatter):
    """Formats log records as single-line JSON objects with correlation context."""

    def format(self, record: logging.LogRecord) -> str:
        log_obj: Dict[str, Any] = {
            "timestamp": datetime.utcfromtimestamp(record.created).isoformat() + "Z",
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
            "session_id": ctx_session_id.get(),
            "student_id": ctx_student_id.get(),
            "tenant_id": ctx_tenant_id.get(),
        }

        if record.exc_info:
            log_obj["exception"] = self.formatException(record.exc_info)

        if hasattr(record, "extra") and isinstance(record.extra, dict):
            log_obj.update(record.extra)

        return json.dumps(log_obj)


def setup_logging(level: str = "INFO", json_output: bool = False) -> logging.Logger:
    """Configures root application logger with filters and formatting."""
    root_logger = logging.getLogger()
    root_logger.setLevel(getattr(logging, level.upper(), logging.INFO))

    # Clear existing handlers to avoid duplicates
    for handler in root_logger.handlers[:]:
        root_logger.removeHandler(handler)

    console_handler = logging.StreamHandler(sys.stdout)
    console_handler.setLevel(getattr(logging, level.upper(), logging.INFO))

    # Apply redaction filter
    console_handler.addFilter(SensitiveDataFilter())

    if json_output:
        console_handler.setFormatter(JSONFormatter())
    else:
        standard_format = (
            "%(asctime)s [%(levelname)s] [%(name)s] "
            "[sid=%(session_id)s] %(message)s"
        )
        # Context-aware standard formatter
        class StandardContextFormatter(logging.Formatter):
            def format(self, record: logging.LogRecord) -> str:
                record.session_id = ctx_session_id.get() or "none"
                return super().format(record)

        console_handler.setFormatter(
            StandardContextFormatter(standard_format, datefmt="%Y-%m-%d %H:%M:%S")
        )

    root_logger.addHandler(console_handler)
    return logging.getLogger("speaking-agent")


def get_logger(name: str) -> logging.Logger:
    """Convenience getter for named loggers."""
    return logging.getLogger(f"speaking-agent.{name}")

