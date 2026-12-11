"""
Unit tests for RagSyllabusRetriever and non-blocking RAG injection in ConversationOrchestrator.
"""

import asyncio
import json
from typing import Any, Dict, List, Optional

import httpx
import pytest

from app.conversation.orchestrator import ConversationOrchestrator
from app.conversation.state import ConversationSession
from app.core.models import (
    ParticipantMetadata,
    ProficiencyLevel,
    TargetLanguage,
    TranscriptionResult,
)
from app.providers.llm.mock_provider import MockLLMProvider
from app.providers.stt.base import BaseSTTProvider
from app.providers.tts.mock_provider import MockTTSProvider
from app.rag.retriever import RagSyllabusRetriever


class CapturingLLMProvider(MockLLMProvider):
    """Mock LLM provider that records messages passed to generate_response."""

    def __init__(self) -> None:
        super().__init__()
        self.captured_messages: List[List[Dict[str, str]]] = []

    async def generate_response(
        self,
        messages: List[Dict[str, str]],
        system_prompt: Optional[str] = None,
        temperature: float = 0.7,
        max_tokens: int = 250,
    ) -> str:
        self.captured_messages.append(messages)
        return await super().generate_response(
            messages=messages,
            system_prompt=system_prompt,
            temperature=temperature,
            max_tokens=max_tokens,
        )


class StubSTTProvider(BaseSTTProvider):
    """Minimal STT stub for testing process_student_audio."""

    def __init__(self, transcript: str) -> None:
        super().__init__(name="stub-stt")
        self.transcript = transcript

    async def initialize(self) -> None:
        return None

    async def transcribe(
        self, audio_data: bytes, language: TargetLanguage = TargetLanguage.ENGLISH
    ) -> TranscriptionResult:
        return TranscriptionResult(
            text=self.transcript,
            language=language,
            duration_seconds=1.2,
            is_empty=not bool(self.transcript.strip()),
            provider_name=self.name,
        )

    def get_livekit_stt(self) -> Any:
        return None

    async def close(self) -> None:
        return None


def _make_session(
    session_id: str = "sess_rag_1",
    course_id: Optional[str] = "course_fr_a1",
    system_prompt: str = "You are a French speaking coach.",
) -> ConversationSession:
    meta = ParticipantMetadata(
        student_id="stu_1",
        tenant_id="tenant_isml",
        session_id=session_id,
        language=TargetLanguage.FRENCH,
        level=ProficiencyLevel.A1,
        course_id=course_id,
    )
    session = ConversationSession(session_id=session_id, metadata=meta)
    session.system_prompt = system_prompt
    session.start()
    return session


@pytest.mark.asyncio
async def test_retriever_formats_chunks_and_sends_correlation_header():
    captured_requests: List[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured_requests.append(request)
        return httpx.Response(
            200,
            json={
                "status": "success",
                "data": {
                    "chunks": [
                        {
                            "sessionNumber": 1,
                            "title": "French Greetings",
                            "chunkText": "Use 'Bonjour' in formal settings and 'Salut' with friends.",
                        },
                        {
                            "sessionNumber": 2,
                            "title": "Polite Questions",
                            "chunkText": "Ask 'Comment allez-vous ?' for polite inquiries.",
                        },
                    ]
                },
            },
        )

    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as client:
        retriever = RagSyllabusRetriever(
            backend_url="http://127.0.0.1:4000",
            timeout_seconds=1.5,
            client=client,
        )
        context = await retriever.retrieve(
            query="How do I greet politely?",
            tenant_id="tenant_isml",
            course_id="course_fr_a1",
            top_k=2,
            request_id="req-corr-123",
        )

    assert len(captured_requests) == 1
    req = captured_requests[0]
    assert str(req.url) == "http://127.0.0.1:4000/api/portals/rag/query"
    assert req.headers.get("x-request-id") == "req-corr-123"
    assert req.headers.get("x-tenant-id") == "tenant_isml"
    sent_json = json.loads(req.content.decode("utf-8"))
    assert sent_json == {
        "query": "How do I greet politely?",
        "topK": 2,
        "tenantId": "tenant_isml",
        "courseId": "course_fr_a1",
    }

    assert "[Session 1 | French Greetings]" in context
    assert "Bonjour" in context
    assert "[Session 2 | Polite Questions]" in context


@pytest.mark.asyncio
async def test_retriever_falls_back_to_context_text_when_no_chunks():
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={"contextText": "Session 3 covers numbers 1 to 20."},
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        retriever = RagSyllabusRetriever(
            backend_url="http://127.0.0.1:4000/api/portals/rag/query",
            client=client,
        )
        result = await retriever.retrieve("numbers")

    assert result == "Session 3 covers numbers 1 to 20."


@pytest.mark.asyncio
async def test_retriever_returns_empty_on_missing_config(monkeypatch):
    monkeypatch.delenv("BACKEND_API_URL", raising=False)
    retriever = RagSyllabusRetriever()
    assert retriever.endpoint_url == ""
    assert await retriever.retrieve("Bonjour") == ""


@pytest.mark.asyncio
async def test_retriever_returns_empty_on_timeout_and_network_error():
    def timeout_handler(_request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("Timed out")

    async with httpx.AsyncClient(transport=httpx.MockTransport(timeout_handler)) as client:
        retriever = RagSyllabusRetriever(backend_url="http://127.0.0.1:4000", client=client)
        assert await retriever.retrieve("Bonjour") == ""

    def error_handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(503, json={"message": "Unavailable"})

    async with httpx.AsyncClient(transport=httpx.MockTransport(error_handler)) as client:
        retriever = RagSyllabusRetriever(backend_url="http://127.0.0.1:4000", client=client)
        assert await retriever.retrieve("Bonjour") == ""


@pytest.mark.asyncio
async def test_orchestrator_injects_syllabus_reference_into_prompt():
    class StaticRetriever(RagSyllabusRetriever):
        async def retrieve(self, query: str, **kwargs: Any) -> str:
            return "- [Session 1 | Greetings] Always use 'Bonjour' before noon."

    llm = CapturingLLMProvider()
    tts = MockTTSProvider()
    orchestrator = ConversationOrchestrator(
        llm_provider=llm,
        tts_provider=tts,
        rag_retriever=StaticRetriever(backend_url="http://127.0.0.1:4000"),
    )
    session = _make_session()

    ai_text, ai_audio = await orchestrator.process_student_speech(
        session=session,
        speech_text="Bonjour professeur!",
    )

    assert len(ai_text) > 0
    assert len(ai_audio) > 0
    assert len(llm.captured_messages) == 1
    first_msg = llm.captured_messages[0][0]
    assert first_msg["role"] == "system"
    assert first_msg["content"].startswith("[Syllabus Reference]\n")
    assert "Always use 'Bonjour' before noon." in first_msg["content"]
    assert "You are a French speaking coach." in first_msg["content"]


@pytest.mark.asyncio
async def test_orchestrator_process_student_audio_with_failing_retriever_stays_non_blocking():
    class BrokenRetriever(RagSyllabusRetriever):
        async def retrieve(self, query: str, **kwargs: Any) -> str:
            raise RuntimeError("Backend down")

    llm = CapturingLLMProvider()
    tts = MockTTSProvider()
    stt = StubSTTProvider("Je m'appelle Marie.")
    orchestrator = ConversationOrchestrator(
        llm_provider=llm,
        tts_provider=tts,
        rag_retriever=BrokenRetriever(backend_url="http://127.0.0.1:4000"),
    )
    session = _make_session()

    transcription, ai_text, ai_audio = await orchestrator.process_student_audio(
        session=session,
        audio_data=b"fake-pcm-audio",
        stt_provider=stt,
    )

    assert transcription.text == "Je m'appelle Marie."
    assert len(ai_text) > 0
    assert len(ai_audio) > 0
    first_msg = llm.captured_messages[0][0]
    assert first_msg["role"] == "system"
    assert first_msg["content"] == "You are a French speaking coach."


@pytest.mark.asyncio
async def test_orchestrator_timeout_guard_protects_slow_retriever(monkeypatch):
    class SlowRetriever(RagSyllabusRetriever):
        async def retrieve(self, query: str, **kwargs: Any) -> str:
            await asyncio.sleep(5.0)
            return "Should never arrive"

    # Speed up wait_for timeout slightly only if needed; here verify real guard <= 1.6s
    llm = CapturingLLMProvider()
    tts = MockTTSProvider()
    orchestrator = ConversationOrchestrator(
        llm_provider=llm,
        tts_provider=tts,
        rag_retriever=SlowRetriever(backend_url="http://127.0.0.1:4000"),
    )
    session = _make_session(system_prompt="")

    ai_text, _ = await orchestrator.process_student_speech(session, "Salut!")
    assert len(ai_text) > 0
    assert all(
        "[Syllabus Reference]" not in m["content"] for m in llm.captured_messages[0]
    )
