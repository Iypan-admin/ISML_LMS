# ISML Speaking Agent — System Architecture Document

## 1. Architectural Overview

The ISML Speaking Agent is an independent, production-grade real-time voice microservice built with Python 3.11+ and the official LiveKit Agents framework. It acts as an autonomous conversational voice coach that connects to student voice rooms via WebRTC on LiveKit Cloud (`wss://neet-n80sqwyo.livekit.cloud`).

```
                    ┌───────────────────────────┐
                    │  Next.js Frontend (/web)  │
                    │   Student Dashboard UI    │
                    └─────────────┬─────────────┘
                                  │ 1. Request Session Token
                                  ▼
                    ┌───────────────────────────┐
                    │  NestJS Backend (/backend)│
                    │   Auth & Token Dispenser  │
                    └─────────────┬─────────────┘
                                  │ 2. Issues Signed LiveKit Token
                                  ▼
┌────────────────────────────────────────────────────────────────────────┐
│                        LiveKit Cloud SFU Cluster                       │
│                     (wss://neet-n80sqwyo.livekit.cloud)                 │
└───────────────────▲───────────────────────────────▲────────────────────┘
                    │ 3. WebRTC Audio Stream        │ 4. WebRTC Audio Stream
                    │    (Student Mic / Speaker)    │    (Agent In / Out)
                    │                               │
┌───────────────────┴───────────────────────────────┴────────────────────┐
│                    Python Speaking Agent Microservice                  │
│                        (D:\ISML\ISML_LMS\speaking-agent)               │
│                                                                        │
│  ┌──────────────────────────────────────────────────────────────────┐  │
│  │                    LiveKit Agent Worker Loop                     │  │
│  └──────────────────────────────────┬───────────────────────────────┘  │
│                                     ▼                                  │
│  ┌──────────────────────────────────────────────────────────────────┐  │
│  │                     Voice Processing Pipeline                    │  │
│  │                                                                  │  │
│  │   [Silero VAD] ──> [STT: Deepgram] ──> [LLM: OpenAI/Gemini]      │  │
│  │                                                │                 │  │
│  │   [WebRTC Output] <── [TTS: Cartesia/OpenAI] <─┘                 │  │
│  └──────────────────────────────────┬───────────────────────────────┘  │
│                                     ▼                                  │
│  ┌──────────────────────────────────────────────────────────────────┐  │
│  │            Session State, Concurrency & Telemetry                │  │
│  │   • In-memory SessionManager (Bounded Concurrency)               │  │
│  │   • Multi-Tenant Isolation (tenant_id, student_id, session_id)   │  │
│  │   • Structured Metrics & Redacted Logging Filter                 │  │
│  └──────────────────────────────────┬───────────────────────────────┘  │
│                                     │ 5. Session Evaluation Record     │
│                                     ▼    (POST /api/v1/speaking/eval)  │
│                           [NestJS Backend Gateway]                     │
│                                     │                                  │
│                                     ▼                                  │
│                    [Supabase DB: SpeakingAIEvaluations]                │
└────────────────────────────────────────────────────────────────────────┘
```

## 2. Core Modules & Responsibilities

| Module Path | Primary Responsibility |
| :--- | :--- |
| `app/main.py` | CLI and process entrypoint, banner diagnostics, signal handling. |
| `app/agent/worker.py` | Official LiveKit Agents worker loop, job connection, session assignment. |
| `app/agent/voice_agent.py` | Per-room voice session lifecycle, track subscription, speech turn dispatch. |
| `app/config/settings.py` | Pydantic Settings management, environment variable loading, secret masking. |
| `app/core/models.py` | Pydantic data schemas: `ParticipantMetadata`, `AudioTurn`, `TargetLanguage`. |
| `app/core/exceptions.py` | Categorized domain exceptions (`STTError`, `LLMError`, `TTSError`, `SessionLimitExceededError`). |
| `app/core/retry.py` | Async exponential backoff with jitter and retryable exception filtering. |
| `app/core/windows_compat.py` | Platform bootstrap providing fallback interfaces for Windows SAC/WDAC security constraints. |
| `app/providers/` | Pluggable abstraction suite for STT (Deepgram/Mock), LLM (OpenAI/Mock), and TTS (OpenAI/Mock). |
| `app/conversation/` | Session manager, state transitions, bounded concurrency, turn orchestration. |
| `app/languages/` | Language profiles, STT/TTS codes, level constraints (CEFR A1–C2, JLPT N5–N1), and system prompt builders. |
| `app/evaluation/` | Scorecard synthesis, phonetic error tracking, schema conformity with Prisma `SpeakingAIEvaluations`. |
| `app/observability/` | Correlation-aware structured logging (tenant, student, session) and latency/error metric registries. |
| `app/security/` | Sensitive data regex redaction, logging filters, room validation, prompt injection sanitization. |
| `app/services/health.py` | Operational health and saturation metrics for load balancers. |

## 3. High-Availability & Scalability Architecture

### Horizontal Worker Scaling
1. **Stateless Worker Pool:** Workers register with LiveKit Cloud using a shared agent name (`isml-speaking-coach`). LiveKit's server automatically distributes new room jobs among registered workers via round-robin / load-aware dispatch.
2. **Bounded Concurrency:** Each worker process enforces `MAX_CONCURRENT_SESSIONS` (default 50). When capacity is reached, new sessions are rejected or deferred to peer workers.
3. **Session Resource Limits:** Maximum duration (`SESSION_TIMEOUT_SECONDS = 900`) and idle silence limits (`SILENCE_TIMEOUT_SECONDS = 60`) prevent hung audio tracks from leaking CPU cycles.
4. **Memory Management:** Session objects are freed immediately upon room disconnection. Stale sessions are purged by `SessionManager.reap_stale_sessions()`.

## 4. Security by Design
- **Credential Protection:** All third-party API keys and secrets use Pydantic `SecretStr`, preventing inadvertent display in `repr()` or string dumps.
- **Log Redaction:** `SensitiveDataFilter` automatically scans all log messages and arguments, masking JWTs, API keys, passwords, and emails.
- **Multi-Tenant Scoping:** All rooms and sessions require strict naming: `speaking_<tenant_id>_<student_id>_<session_id>`. The worker validates tenant isolation at the boundary before creating session state.
- **Backend-Mediated Access:** The worker does not accept raw client dispatches; LiveKit tokens must be minted by the authenticated LMS backend.

