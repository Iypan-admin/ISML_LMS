"""
ISML Speaking Agent - Service Main Entrypoint.
Initializes logging, validates settings, and launches the LiveKit worker.
"""

import sys
import os
import multiprocessing
import logging

if os.name == 'posix':
    try:
        multiprocessing.set_start_method('fork', force=True)
    except RuntimeError:
        pass

from fastapi import FastAPI

from app.core import windows_compat  # Apply compatibility bootstrap before any livekit import
from app.config.settings import get_settings
from app.observability.logger import setup_logging
from app.agent.worker import SpeakingAgentWorker
from app.ai_chatbot.router import router as ai_chatbot_router

app = FastAPI(
    title="ISML Speaking Agent & AI Chatbot",
    version="1.0.0",
    description="Unified service for LiveKit speaking coaching and AI language-learning chatbot.",
)
app.include_router(ai_chatbot_router)


def main():
    """Main CLI entrypoint for speaking-agent."""
    settings = get_settings()
    logger = setup_logging(level=settings.LOG_LEVEL)

    logger.info("=" * 60)
    logger.info("ISML LMS — MULTILINGUAL AI SPEAKING AGENT WORKER")
    logger.info("=" * 60)

    summary = settings.get_safe_summary()
    logger.info(f"Environment:       {summary['environment']}")
    logger.info(f"LiveKit Cloud Host:{summary['livekit_url_host']}")
    logger.info(f"STT Provider:      {summary['stt_provider']}")
    logger.info(f"LLM Provider:      {summary['llm_provider']}")
    logger.info(f"TTS Provider:      {summary['tts_provider']}")
    logger.info(f"Max Concurrent:    {summary['max_concurrent_sessions']}")
    logger.info("=" * 60)

    worker = SpeakingAgentWorker(settings=settings)

    try:
        # When invoked with arguments (e.g. 'dev' or 'start'), pass directly to livekit.agents.cli
        worker.run()
    except KeyboardInterrupt:
        logger.info("Worker received interrupt signal. Shutting down gracefully...")
    except Exception as e:
        logger.critical(f"Unhandled fatal exception in Speaking Agent worker: {e}", exc_info=True)
        sys.exit(1)


if __name__ == "__main__":
    main()

