"""
Conversation Orchestrator for managing individual speech turns and LLM reasoning.
Connects STT transcriptions to LLM responses and TTS synthesis with observability,
streaming support, bounded conversation memory, and prompt injection defense.
"""

import asyncio
import time
import logging
from typing import Tuple, Optional, AsyncIterator, List, Dict, Sequence, Any
from app.core.exceptions import LLMError, TTSError
from app.security.validation import (
    sanitize_input_prompt,
    detect_prompt_injection,
    wrap_student_utterance,
)
from app.conversation.state import ConversationSession
from app.providers.llm.base import BaseLLMProvider
from app.providers.tts.base import BaseTTSProvider
from app.providers.tts.tts_cache import TtsPhraseCache
from app.providers.stt.base import BaseSTTProvider
from app.providers.tts.stream_buffer import buffer_token_stream_to_sentences
from app.providers.resilient_router import CircuitState, ResilientProviderRouter
from app.core.models import TranscriptionResult
from app.observability.metrics import metrics
from app.observability.tracer import async_span
from app.rag.retriever import RagSyllabusRetriever

logger = logging.getLogger("speaking-agent.orchestrator")


class ConversationOrchestrator:
    """Coordinates conversational turn processing between STT, LLM and TTS."""

    def __init__(
        self,
        llm_provider: BaseLLMProvider,
        tts_provider: BaseTTSProvider,
        rag_retriever: Optional[RagSyllabusRetriever] = None,
        llm_fallbacks: Optional[Sequence[BaseLLMProvider]] = None,
        tts_fallbacks: Optional[Sequence[BaseTTSProvider]] = None,
        tts_cache: Optional[TtsPhraseCache] = None,
    ):
        self.llm = llm_provider
        self.tts = tts_provider
        self.rag_retriever = rag_retriever if rag_retriever is not None else RagSyllabusRetriever()
        self.llm_fallbacks: List[BaseLLMProvider] = list(llm_fallbacks) if llm_fallbacks else []
        self.tts_fallbacks: List[BaseTTSProvider] = list(tts_fallbacks) if tts_fallbacks else []
        self.tts_cache: TtsPhraseCache = tts_cache if tts_cache is not None else TtsPhraseCache()

        self._llm_router = ResilientProviderRouter(
            providers=[llm_provider, *self.llm_fallbacks],
        )
        self._tts_router = ResilientProviderRouter(
            providers=[tts_provider, *self.tts_fallbacks],
        )

    async def process_student_audio(
        self,
        session: ConversationSession,
        audio_data: bytes,
        stt_provider: BaseSTTProvider,
    ) -> Tuple[TranscriptionResult, str, bytes]:
        """
        Executes a complete audio-driven student turn:
        1. Transcribes audio bytes using the configured STT provider.
        2. Validates non-empty transcript.
        3. Passes text to LLM and TTS pipeline.
        """
        transcription = await stt_provider.transcribe(
            audio_data=audio_data, language=session.metadata.language
        )
        if transcription.is_empty or not transcription.text.strip():
            return transcription, "", b""

        ai_text, ai_audio = await self.process_student_speech(
            session=session,
            speech_text=transcription.text,
            audio_duration_seconds=transcription.duration_seconds,
        )
        return transcription, ai_text, ai_audio

    async def process_student_speech(
        self,
        session: ConversationSession,
        speech_text: str,
        audio_duration_seconds: float = 0.0,
    ) -> Tuple[str, bytes]:
        """
        Executes a complete student speech turn:
        1. Sanitizes incoming transcript and checks injection patterns.
        2. Records student AudioTurn.
        3. Prompts LLM for response with bounded context memory & rolling summary.
        4. Synthesizes audio using TTS.
        5. Records AI AudioTurn and updates metrics.
        """
        clean_text = sanitize_input_prompt(speech_text)
        if not clean_text:
            return "", b""

        is_injected, pattern = detect_prompt_injection(clean_text)
        if is_injected:
            logger.warning(
                f"Prompt injection pattern detected in session '{session.session_id}': '{pattern}'. "
                f"Delimiting utterance with strict security fences."
            )

        # Record student turn in session state
        session.add_turn("student", clean_text, duration=audio_duration_seconds)
        metrics.record_turn()

        async with async_span(
            "orchestrator.process_student_speech",
            session_id=session.session_id,
        ):
            # Non-blocking syllabus RAG retrieval (strict 1.5s guard)
            rag_context = await self._fetch_rag_context(session, clean_text)

            # Step 1: Query LLM with bounded sliding window and rolling summary
            t0 = time.perf_counter()
            try:
                async with async_span(
                    "llm_ttft",
                    session_id=session.session_id,
                    provider=self.llm.name,
                ):
                    ai_text = await self._generate_ai_response(session, rag_context=rag_context)
            except Exception as e:
                metrics.record_error("LLM")
                logger.error(f"Error generating LLM response for session '{session.session_id}': {e}")
                raise LLMError(f"LLM generation failed: {e}", provider_name=self.llm.name) from e

            llm_latency_ms = (time.perf_counter() - t0) * 1000

            # Step 2: Synthesize TTS Audio
            t1 = time.perf_counter()
            try:
                async with async_span(
                    "tts",
                    session_id=session.session_id,
                    provider=self.tts.name,
                ):
                    ai_audio = await self._synthesize_audio(ai_text)
            except Exception as e:
                metrics.record_error("TTS")
                logger.error(f"Error synthesizing TTS for session '{session.session_id}': {e}")
                raise TTSError(f"TTS synthesis failed: {e}", provider_name=self.tts.name) from e

            tts_latency_ms = (time.perf_counter() - t1) * 1000

            # Record agent turn
            session.add_turn(
                "agent",
                ai_text,
                latency_ms=round(llm_latency_ms + tts_latency_ms, 1),
            )

            logger.info(
                f"Turn complete for session '{session.session_id}' | "
                f"LLM: {llm_latency_ms:.1f}ms | TTS: {tts_latency_ms:.1f}ms | Words: {len(ai_text.split())}"
            )
            return ai_text, ai_audio

    async def stream_student_speech(
        self,
        session: ConversationSession,
        speech_text: str,
        audio_duration_seconds: float = 0.0,
    ) -> AsyncIterator[str]:
        """
        Asynchronously streams token deltas from the LLM for real-time voice synthesis.
        Records student and completed agent turns in session state.
        """
        clean_text = sanitize_input_prompt(speech_text)
        if not clean_text:
            return

        is_injected, pattern = detect_prompt_injection(clean_text)
        if is_injected:
            logger.warning(
                f"Prompt injection pattern detected during stream in session '{session.session_id}': '{pattern}'"
            )

        session.add_turn("student", clean_text, duration=audio_duration_seconds)
        metrics.record_turn()

        rag_context = await self._fetch_rag_context(session, clean_text)
        context_messages = self._build_context_messages(session, rag_context=rag_context)
        accumulated_text = []

        t0 = time.perf_counter()
        ttft_recorded = False

        async with async_span(
            "orchestrator.stream_student_speech",
            session_id=session.session_id,
            provider=self.llm.name,
        ):
            try:
                async with async_span(
                    "llm.stream",
                    session_id=session.session_id,
                    provider=self.llm.name,
                ):
                    async for token in self.llm.stream_response(messages=context_messages):
                        if not ttft_recorded:
                            ttft_ms = (time.perf_counter() - t0) * 1000
                            metrics.record_latency("llm_ttft", ttft_ms)
                            ttft_recorded = True

                        accumulated_text.append(token)
                        yield token

            except Exception as e:
                metrics.record_error("LLM")
                logger.error(f"Error during LLM streaming for session '{session.session_id}': {e}")
                raise LLMError(f"LLM streaming failed: {e}", provider_name=self.llm.name) from e

            total_ai_text = "".join(accumulated_text).strip()
            total_latency_ms = (time.perf_counter() - t0) * 1000

            session.add_turn(
                "agent",
                total_ai_text,
                latency_ms=round(total_latency_ms, 1),
            )

    async def stream_student_speech_audio(
        self,
        session: ConversationSession,
        speech_text: str,
        audio_duration_seconds: float = 0.0,
    ) -> AsyncIterator[bytes]:
        """
        End-to-End Real-Time Multilingual Streaming Pipeline:
        Student Speech -> LLM Token Stream -> Sentence Boundary Buffer -> Incremental TTS Audio Chunks.
        Yields playable audio byte chunks to the client as each sentence completes.
        """
        clean_text = sanitize_input_prompt(speech_text)
        if not clean_text:
            return

        is_injected, pattern = detect_prompt_injection(clean_text)
        if is_injected:
            logger.warning(
                f"Prompt injection pattern detected during audio stream in session '{session.session_id}': '{pattern}'"
            )

        session.add_turn("student", clean_text, duration=audio_duration_seconds)
        metrics.record_turn()

        rag_context = await self._fetch_rag_context(session, clean_text)
        context_messages = self._build_context_messages(session, rag_context=rag_context)
        accumulated_text: List[str] = []

        t0 = time.perf_counter()
        ttfa_recorded = False

        async def _token_generator():
            async for token in self.llm.stream_response(messages=context_messages):
                accumulated_text.append(token)
                yield token

        try:
            # Stream sentences incrementally as tokens arrive
            sentence_stream = buffer_token_stream_to_sentences(_token_generator())
            async for sentence in sentence_stream:
                if not sentence.strip():
                    continue

                async for audio_chunk in self.tts.synthesize_stream(sentence):
                    if not ttfa_recorded and len(audio_chunk) > 0:
                        ttfa_ms = (time.perf_counter() - t0) * 1000
                        metrics.record_latency("tts_ttfa", ttfa_ms)
                        ttfa_recorded = True
                    yield audio_chunk

        except Exception as e:
            metrics.record_error("TTS")
            logger.error(f"Error during audio streaming in session '{session.session_id}': {e}")
            raise TTSError(f"Audio streaming failed: {e}", provider_name=self.tts.name) from e

        total_ai_text = "".join(accumulated_text).strip()
        total_latency_ms = (time.perf_counter() - t0) * 1000

        session.add_turn(
            "agent",
            total_ai_text,
            latency_ms=round(total_latency_ms, 1),
        )

    async def _fetch_rag_context(self, session: ConversationSession, query: str) -> str:
        """
        Fetches syllabus context non-blockingly with a strict 1.5s timeout guard.
        Never raises or blocks a live voice turn.
        """
        if not self.rag_retriever or not query or not query.strip():
            return ""
        try:
            tenant_id = getattr(session.metadata, "tenant_id", None)
            course_id = getattr(session.metadata, "course_id", None)
            result = await asyncio.wait_for(
                self.rag_retriever.retrieve(
                    query=query,
                    tenant_id=tenant_id,
                    course_id=course_id,
                ),
                timeout=1.5,
            )
            return result.strip() if isinstance(result, str) else ""
        except asyncio.TimeoutError:
            logger.warning(f"RAG context fetch timed out (>1.5s) for session '{session.session_id}'")
            return ""
        except Exception as exc:
            logger.warning(f"RAG context fetch skipped for session '{session.session_id}': {exc}")
            return ""

    def _build_context_messages(
        self,
        session: ConversationSession,
        rag_context: str = "",
    ) -> List[Dict[str, str]]:
        """
        Constructs context messages using bounded sliding window and rolling summary.
        Enforces XML delimiter isolation on student turns to prevent prompt injection.
        """
        raw_messages = session.get_llm_context_messages()
        secured_messages: List[Dict[str, str]] = []

        for msg in raw_messages:
            role = msg["role"]
            content = msg["content"]
            if role == "user":
                # Ensure student input is wrapped in structural security delimiters
                secured_content = wrap_student_utterance(content)
                secured_messages.append({"role": "user", "content": secured_content})
            else:
                secured_messages.append({"role": role, "content": content})

        if rag_context and rag_context.strip():
            syllabus_block = f"[Syllabus Reference]\n{rag_context.strip()}"
            if secured_messages and secured_messages[0]["role"] == "system":
                secured_messages[0] = {
                    "role": "system",
                    "content": f"{syllabus_block}\n\n{secured_messages[0]['content']}",
                }
            else:
                secured_messages.insert(0, {"role": "system", "content": syllabus_block})

        return secured_messages

    @staticmethod
    def _tts_key_parts(provider: Any, text: str) -> Tuple[str, str, str, str]:
        name = getattr(provider, "name", None) or "tts"
        voice = getattr(provider, "voice", None) or "default"
        language = getattr(provider, "language", None) or "default"
        if hasattr(language, "value"):
            language = language.value
        return (str(name), str(voice), str(language), text)

    def _select_active_tts_provider(self) -> Any:
        states = self._tts_router.get_circuit_states()
        for name, provider in self._tts_router.providers:
            if states.get(name) != CircuitState.OPEN:
                return provider
        return self.tts

    def _get_tts_provider_by_name(self, name: Optional[str]) -> Any:
        if name:
            for prov_name, provider in self._tts_router.providers:
                if prov_name == name:
                    return provider
        return self.tts

    async def _generate_ai_response(
        self,
        session: ConversationSession,
        rag_context: str = "",
    ) -> str:
        messages = self._build_context_messages(session, rag_context=rag_context)
        return await self._llm_router.execute(
            lambda provider: provider.generate_response(
                messages=messages,
                system_prompt=None,  # System prompt is already structured inside context messages
            )
        )

    async def _synthesize_audio(self, text: str) -> bytes:
        use_cache = (
            self.tts_cache is not None
            and isinstance(text, str)
            and bool(text.strip())
            and len(text) <= 220
        )

        if use_cache:
            target_provider = self._select_active_tts_provider()
            cached = self.tts_cache.get_audio(self._tts_key_parts(target_provider, text))
            if cached is not None:
                return cached

        audio_bytes = await self._tts_router.execute(
            lambda provider: provider.synthesize(text)
        )

        if use_cache and audio_bytes:
            used_provider = self._get_tts_provider_by_name(self._tts_router.last_provider_name)
            self.tts_cache.put_audio(self._tts_key_parts(used_provider, text), audio_bytes)

        return audio_bytes
