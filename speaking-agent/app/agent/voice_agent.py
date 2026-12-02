"""
ISML Speaking Coach - LiveKit Voice Agent Session Handler.
Connects real-time WebRTC room audio to STT, LLM, and TTS pipelines.
"""

import json
import logging
import asyncio
from typing import Optional, Any

from app.core.models import (
    ParticipantMetadata,
    TargetLanguage,
    ProficiencyLevel,
    LearningMode,
    PracticeScenario,
)
from app.core.exceptions import ValidationError, AuthorizationError
from app.security.validation import parse_and_validate_room_name
from app.languages.prompts import build_system_prompt
from app.languages.config import get_language_profile
from app.conversation.session_manager import SessionManager
from app.conversation.orchestrator import ConversationOrchestrator
from app.providers.factory import ProviderFactory
from app.config.settings import Settings
from app.evaluation.collector import EvaluationCollector
from app.observability.logger import ctx_session_id, ctx_student_id, ctx_tenant_id

logger = logging.getLogger("speaking-agent.voice_agent")


class VoiceAgentSession:
    """Manages an active real-time voice room session with LiveKit."""

    def __init__(
        self,
        settings: Settings,
        session_manager: SessionManager,
        room_name: str,
        participant_identity: str,
        participant_metadata_str: Optional[str] = None,
    ):
        self.settings = settings
        self.session_manager = session_manager
        self.room_name = room_name
        self.participant_identity = participant_identity
        self.participant_metadata_str = participant_metadata_str
        self.metadata: Optional[ParticipantMetadata] = None
        self.session = None
        self.orchestrator: Optional[ConversationOrchestrator] = None

    async def initialize(self) -> None:
        """Parses room/metadata, registers session with SessionManager, and builds prompt."""
        # 1. Parse and validate room name
        tenant_id, student_id, session_id = parse_and_validate_room_name(self.room_name)

        # 2. Parse participant metadata if provided, otherwise construct from room info
        if self.participant_metadata_str:
            try:
                meta_dict = json.loads(self.participant_metadata_str)
                self.metadata = ParticipantMetadata(**meta_dict)
            except Exception as e:
                logger.warning(
                    f"Could not parse participant metadata string ({e}). Falling back to room parameters."
                )
                self.metadata = ParticipantMetadata(
                    student_id=student_id,
                    tenant_id=tenant_id,
                    session_id=session_id,
                )
        else:
            self.metadata = ParticipantMetadata(
                student_id=student_id,
                tenant_id=tenant_id,
                session_id=session_id,
            )

        # Strict security gate: Enforce that participant token metadata matches room envelope
        expected_room = f"speaking_{self.metadata.tenant_id}_{self.metadata.student_id}_{self.metadata.session_id}"
        if self.room_name != expected_room:
            raise AuthorizationError(
                f"Participant metadata claims ({self.metadata.tenant_id}/{self.metadata.student_id}/{self.metadata.session_id}) "
                f"do not match room envelope '{self.room_name}'"
            )

        # Set logging context variables
        ctx_session_id.set(self.metadata.session_id)
        ctx_student_id.set(self.metadata.student_id)
        ctx_tenant_id.set(self.metadata.tenant_id)

        # 3. Register session
        self.session = self.session_manager.create_session(self.metadata)
        self.session.start()

        # 4. Construct language system prompt
        self.session.system_prompt = build_system_prompt(
            language=self.metadata.language,
            level=self.metadata.level,
            mode=self.metadata.mode,
            scenario=self.metadata.scenario,
        )

        # 5. Initialize providers & orchestrator
        stt_prov, llm_prov, tts_prov = ProviderFactory.create_provider_suite(
            self.settings, self.metadata.language
        )
        self.orchestrator = ConversationOrchestrator(
            llm_provider=llm_prov,
            tts_provider=tts_prov,
        )

        logger.info(
            f"VoiceAgentSession initialized successfully for room '{self.room_name}' "
            f"| Language: {self.metadata.language.value.upper()} | Level: {self.metadata.level.value}"
        )

    async def handle_speech_input(self, text: str, duration: float = 0.0) -> Optional[str]:
        """Processes transcribed student speech and returns the AI response text."""
        if not self.session or not self.orchestrator:
            return None

        ai_text, _ = await self.orchestrator.process_student_speech(
            session=self.session,
            speech_text=text,
            audio_duration_seconds=duration,
        )
        return ai_text

    async def _dispatch_evaluation_webhook(self, summary: Any) -> None:
        """Posts evaluation summary to LMS backend webhook."""
        env_val = getattr(self.settings.ENVIRONMENT, "value", str(self.settings.ENVIRONMENT)).lower()
        stt_val = getattr(self.settings.STT_PROVIDER, "value", str(self.settings.STT_PROVIDER)).lower()
        if env_val == "test" or stt_val == "mock":
            return

        backend_url = getattr(self.settings, "BACKEND_INTERNAL_URL", "http://localhost:4000")
        webhook_url = f"{backend_url.rstrip('/')}/api/speaking/session/{summary.session_id}/evaluation"
        try:
            import httpx
            payload = {
                "sessionId": summary.session_id,
                "studentId": summary.student_id,
                "tenantId": summary.tenant_id,
                "pronunciationScorePct": summary.pronunciation_score_pct,
                "fluencyScorePct": summary.fluency_score_pct,
                "grammarScorePct": summary.grammar_score_pct,
                "vocabularyScorePct": summary.vocabulary_score_pct,
                "accuracyScorePct": summary.accuracy_score_pct,
                "overallScorePct": round(
                    (
                        summary.pronunciation_score_pct
                        + summary.fluency_score_pct
                        + summary.grammar_score_pct
                        + summary.vocabulary_score_pct
                        + summary.accuracy_score_pct
                    )
                    / 5.0,
                    1,
                ),
                "totalTurns": summary.total_turns,
                "aiFeedbackText": summary.ai_feedback,
                "evaluationPayload": summary.model_dump() if hasattr(summary, "model_dump") else summary.dict(),
            }
            async with httpx.AsyncClient(timeout=5.0) as client:
                res = await client.post(webhook_url, json=payload)
                if res.status_code < 400:
                    logger.info(f"LMS evaluation webhook dispatched successfully for {summary.session_id}")
                else:
                    logger.warning(f"LMS evaluation webhook returned status {res.status_code}: {res.text}")
        except Exception as e:
            logger.warning(f"LMS evaluation webhook dispatch notice: {e}")

    async def close(self, success: bool = True) -> None:
        """Completes session, produces evaluation summary, and releases resources."""
        if self.session:
            summary = EvaluationCollector.compile_session_summary(self.session)
            logger.info(
                f"Session '{self.session.session_id}' concluded. Evaluation: "
                f"Pronunciation: {summary.pronunciation_score_pct}%, "
                f"Fluency: {summary.fluency_score_pct}%, "
                f"Turns: {summary.total_turns}"
            )
            # Dispatch webhook callback to LMS backend
            try:
                await self._dispatch_evaluation_webhook(summary)
            except Exception as e:
                logger.warning(f"Failed to dispatch evaluation webhook: {e}")

            self.session_manager.remove_session(self.session.session_id, success=success)
            self.session = None

