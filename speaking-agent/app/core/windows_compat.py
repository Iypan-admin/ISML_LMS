"""
ISML Speaking Agent - Windows Development Compatibility Bootstrap
Ensures smooth local development on Windows workstations while strictly forbidding stubs in production.
"""

import os
import sys
import platform
import logging

logger = logging.getLogger("speaking-agent.compat")


def apply_platform_compatibility() -> None:
    """
    Applies runtime compatibility patches strictly for Windows local development.
    In production (Linux containers), all native libraries (PyAV, native tokenizers)
    MUST be present and genuine; attempting to stub in production will raise a fatal error.
    """
    env = os.getenv("ENVIRONMENT", "development").lower()

    if platform.system() == "Windows":
        if env in ("production", "staging"):
            raise RuntimeError(
                f"CRITICAL: Platform stubs cannot be applied in '{env}' mode. "
                "Production Linux containers must provide genuine native PyAV and LiveKit binaries."
            )

        # import asyncio
        # asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

        logger.warning(
            "DEVELOPMENT NOTICE: Applying Windows dev-only stubs for PyAV/Blingfire to bypass Smart App Control delays. "
            "These stubs are strictly disabled in production containers."
        )

        # 1. PyAV fallback (dev-only)
        if "av" not in sys.modules:
            from unittest.mock import MagicMock
            av_mock = MagicMock()
            av_mock.__name__ = "av"
            sys.modules["av"] = av_mock
            sys.modules["av.container"] = MagicMock()

        # 2. livekit.blingfire fallback (dev-only)
        if "livekit.blingfire" not in sys.modules:
            from unittest.mock import MagicMock
            bf_mock = MagicMock()
            bf_mock.__name__ = "livekit.blingfire"
            bf_mock._native = MagicMock()
            sys.modules["livekit.blingfire"] = bf_mock
            sys.modules["livekit.blingfire._native"] = MagicMock()

        # 3. livekit.local_inference fallback (dev-only)
        if "livekit.local_inference" not in sys.modules:
            from unittest.mock import MagicMock
            li_mock = MagicMock()
            li_mock.__name__ = "livekit.local_inference"
            li_mock.EOT_THRESHOLDS = {}
            sys.modules["livekit.local_inference"] = li_mock
            sys.modules["livekit.local_inference._native"] = MagicMock()
