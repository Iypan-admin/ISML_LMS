"""
Pytest configuration and shared fixtures for ISML Speaking Agent test suite.
"""

import pytest
import os
import sys
import asyncio

from pydantic import SecretStr

from app.core import windows_compat  # Apply compatibility bootstrap
from app.config.settings import Settings, AppEnvironment, STTProviderType, LLMProviderType, TTSProviderType
from app.core.models import (
    ParticipantMetadata,
    TargetLanguage,
    ProficiencyLevel,
    LearningMode,
    PracticeScenario,
)
from app.conversation.session_manager import SessionManager
from app.conversation.state import ConversationSession
from app.providers.stt.mock_provider import MockSTTProvider
from app.providers.llm.mock_provider import MockLLMProvider
from app.providers.tts.mock_provider import MockTTSProvider
from app.conversation.orchestrator import ConversationOrchestrator


@pytest.fixture
def mock_settings() -> Settings:
    """Provides a deterministic test settings configuration."""
    return Settings(
        ENVIRONMENT=AppEnvironment.TEST,
        DEBUG=True,
        LOG_LEVEL="DEBUG",
        LIVEKIT_URL="wss://test.livekit.cloud",
        LIVEKIT_API_KEY=SecretStr("test_key"),
        LIVEKIT_API_SECRET=SecretStr("test_secret"),
        STT_PROVIDER=STTProviderType.MOCK,
        LLM_PROVIDER=LLMProviderType.MOCK,
        TTS_PROVIDER=TTSProviderType.MOCK,
        MAX_CONCURRENT_SESSIONS=5,
        SESSION_TIMEOUT_SECONDS=60,
    )


@pytest.fixture
def mock_participant_metadata() -> ParticipantMetadata:
    """Provides a valid test participant metadata object."""
    return ParticipantMetadata(
        student_id="student_12345",
        tenant_id="tenant_isml_001",
        session_id="session_test_999",
        language=TargetLanguage.ENGLISH,
        level=ProficiencyLevel.B1,
        mode=LearningMode.PERSONAL_PRACTICE,
        scenario=PracticeScenario.FREE_CONVERSATION,
    )


@pytest.fixture
def session_manager(mock_settings: Settings) -> SessionManager:
    """Provides a SessionManager initialized with test capacity."""
    return SessionManager(
        max_concurrent=mock_settings.MAX_CONCURRENT_SESSIONS,
        session_timeout_seconds=mock_settings.SESSION_TIMEOUT_SECONDS,
    )


@pytest.fixture
def conversation_session(mock_participant_metadata: ParticipantMetadata) -> ConversationSession:
    """Provides an initialized ConversationSession."""
    session = ConversationSession(
        session_id=mock_participant_metadata.session_id,
        metadata=mock_participant_metadata,
    )
    session.system_prompt = "You are a test coach."
    session.start()
    return session


@pytest.fixture
def orchestrator() -> ConversationOrchestrator:
    """Provides an orchestrator wired to mock AI providers."""
    return ConversationOrchestrator(
        llm_provider=MockLLMProvider(),
        tts_provider=MockTTSProvider(),
    )

