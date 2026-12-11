"""
Asynchronous Syllabus RAG Retriever for ISML Speaking Agent.

Queries the LMS backend `/api/portals/rag/query` endpoint with a strict 1.5s timeout
and `X-Request-Id` correlation header, returning formatted syllabus reference text
or `""` safely when unconfigured, timed out, or unreachable.
"""

import asyncio
import logging
import os
import uuid
from typing import Any, Dict, List, Optional

import httpx

logger = logging.getLogger("speaking-agent.rag")

MAX_RAG_TIMEOUT_SECONDS = 1.5


class RagSyllabusRetriever:
    """Non-blocking syllabus context retriever backed by the LMS RAG query endpoint."""

    def __init__(
        self,
        backend_url: Optional[str] = None,
        timeout_seconds: float = MAX_RAG_TIMEOUT_SECONDS,
        auth_token: Optional[str] = None,
        client: Optional[httpx.AsyncClient] = None,
    ) -> None:
        raw_url = (
            backend_url
            if backend_url is not None
            else os.environ.get("BACKEND_API_URL", "")
        ).strip()
        self.endpoint_url = self._build_endpoint_url(raw_url)
        self.timeout_seconds = min(max(float(timeout_seconds), 0.1), MAX_RAG_TIMEOUT_SECONDS)
        raw_token = (
            auth_token
            if auth_token is not None
            else os.environ.get("BACKEND_INTERNAL_SECRET", "")
        )
        self.auth_token = raw_token.strip() if raw_token else ""
        self._client = client

    @staticmethod
    def _build_endpoint_url(raw_url: str) -> str:
        if not raw_url:
            return ""
        cleaned = raw_url.rstrip("/")
        if cleaned.endswith("/api/portals/rag/query"):
            return cleaned
        return f"{cleaned}/api/portals/rag/query"

    @staticmethod
    def format_chunks(chunks: List[Dict[str, Any]]) -> str:
        """Formats retrieved syllabus chunk dicts into concise prompt context lines."""
        lines: List[str] = []
        for chunk in chunks:
            if not isinstance(chunk, dict):
                continue
            text = str(
                chunk.get("chunkText")
                or chunk.get("chunk_text")
                or chunk.get("text")
                or ""
            ).strip()
            if not text:
                continue

            session_num = chunk.get("sessionNumber")
            if session_num is None:
                session_num = chunk.get("session_number")
            title = str(chunk.get("title") or "").strip()

            header_parts: List[str] = []
            if session_num is not None and str(session_num).strip() != "":
                header_parts.append(f"Session {session_num}")
            if title:
                header_parts.append(title)

            if header_parts:
                lines.append(f"- [{' | '.join(header_parts)}] {text}")
            else:
                lines.append(f"- {text}")
        return "\n".join(lines)

    @classmethod
    def _format_response_payload(cls, body: Any) -> str:
        if not isinstance(body, dict):
            return ""
        data = body.get("data") if isinstance(body.get("data"), dict) else body

        chunks = data.get("chunks")
        if isinstance(chunks, list) and chunks:
            formatted = cls.format_chunks(chunks)
            if formatted:
                return formatted

        context_text = data.get("contextText") or data.get("context_text") or ""
        if isinstance(context_text, str) and context_text.strip():
            return context_text.strip()

        return ""

    async def retrieve(
        self,
        query: str,
        tenant_id: Optional[str] = None,
        course_id: Optional[str] = None,
        session_number: Optional[int] = None,
        top_k: int = 3,
        request_id: Optional[str] = None,
    ) -> str:
        """
        Queries the backend syllabus RAG endpoint with strict 1.5s guard.
        Returns formatted syllabus context string or "" on missing config, timeout, or error.
        """
        if not self.endpoint_url or not query or not query.strip():
            return ""

        correlation_id = request_id or str(uuid.uuid4())
        headers: Dict[str, str] = {
            "Content-Type": "application/json",
            "X-Request-Id": correlation_id,
        }
        if tenant_id:
            headers["X-Tenant-Id"] = tenant_id
        if self.auth_token:
            headers["Authorization"] = f"Bearer {self.auth_token}"

        payload: Dict[str, Any] = {
            "query": query.strip(),
            "topK": top_k,
        }
        if tenant_id:
            payload["tenantId"] = tenant_id
        if course_id:
            payload["courseId"] = course_id
        if session_number is not None:
            payload["sessionNumber"] = session_number

        try:
            if self._client is not None:
                response = await asyncio.wait_for(
                    self._client.post(
                        self.endpoint_url,
                        json=payload,
                        headers=headers,
                        timeout=self.timeout_seconds,
                    ),
                    timeout=self.timeout_seconds,
                )
            else:
                async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
                    response = await asyncio.wait_for(
                        client.post(self.endpoint_url, json=payload, headers=headers),
                        timeout=self.timeout_seconds,
                    )

            if response.status_code >= 400:
                logger.warning(
                    f"RAG query returned HTTP {response.status_code} (request_id={correlation_id})"
                )
                return ""

            body = response.json()
            return self._format_response_payload(body)

        except (asyncio.TimeoutError, httpx.TimeoutException):
            logger.warning(
                f"RAG query timed out after {self.timeout_seconds}s (request_id={correlation_id})"
            )
            return ""
        except Exception as exc:
            logger.warning(
                f"RAG query failed gracefully (request_id={correlation_id}): {exc}"
            )
            return ""
