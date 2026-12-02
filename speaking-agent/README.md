# ISML LMS — Multilingual AI Speaking Agent

Production-grade real-time voice AI microservice for the ISML LMS platform. Provides autonomous conversational language coaching across German, French, Spanish, Japanese, and English.

Built on **Python 3.11+**, the **official LiveKit Agents framework**, and modular Speech-to-Text (STT), Large Language Model (LLM), and Text-to-Speech (TTS) provider pipelines.

---

## 1. Architecture Overview

```text
Student Browser (WebRTC) <──> LiveKit Cloud SFU <──> Speaking Agent Worker (Python)
                                                             │
                 ┌───────────────────────────────────────────┴───────────────────────────────────────────┐
                 ▼                                           ▼                                           ▼
          Speech-to-Text                              Conversational LLM                          Text-to-Speech
    (Deepgram Nova-2 / Mock)                     (OpenAI / Gemini / Mock)                    (OpenAI / Cartesia / Mock)
```

The Speaking Agent is a standalone worker service that:
- Connects to LiveKit Cloud via WebRTC.
- Automatically handles incoming student voice sessions based on metadata attached to backend-issued room tokens.
- Manages bounded concurrent sessions with memory and timeout protection.
- Orchestrates multi-turn speech loops with sub-second latency tracking.
- Emits structured evaluation payloads conforming to the LMS database schema (`SpeakingAIEvaluations`).

---

## 2. Directory Layout

```text
speaking-agent/
├── app/
│   ├── main.py                  # CLI and worker entrypoint
│   ├── agent/                   # LiveKit Worker & Voice Agent session handlers
│   ├── config/                  # Pydantic Settings & environment validation
│   ├── core/                    # Domain models, exceptions, retry logic, Windows compat
│   ├── providers/               # Modular provider interfaces (STT, LLM, TTS) & Factory
│   │   ├── stt/                 # Deepgram & Mock STT
│   │   ├── llm/                 # OpenAI & Mock LLM
│   │   └── tts/                 # OpenAI & Mock TTS
│   ├── conversation/            # Session manager, state transitions, turn orchestrator
│   ├── languages/               # Language profiles (DE, FR, ES, JA, EN) & system prompts
│   ├── evaluation/              # Scorecard compiler & evaluation schemas
│   ├── observability/           # Correlation logger (JSON/text) & metrics registry
│   ├── security/                # Sensitive data redaction, room validation, prompt sanitization
│   └── services/                # Health check and capacity diagnostics
├── tests/
│   ├── unit/                    # Settings, provider, and session lifecycle unit tests
│   ├── security/                # Redaction, room validation, and sanitization tests
│   └── integration/             # Full pipeline lifecycle & multilingual prompt tests
├── scripts/
│   ├── run_worker.py            # Local process launcher
│   └── verify_environment.py   # Pre-flight environment diagnostic script
├── docs/
│   ├── ARCHITECTURE.md          # In-depth architectural specification
│   └── PHASE4_INTEGRATION_CONTRACT.md # NestJS-to-Python integration contract
├── requirements.txt             # Locked dependencies
├── pytest.ini                   # Pytest configuration
├── .env.example                 # Environment configuration template
└── README.md                    # Service documentation
```

---

## 3. Prerequisites & Setup

### Requirements
- **Python 3.11.9+** (installed and available on PATH).
- **LiveKit Cloud** credentials (URL, API Key, API Secret).

### Installation

1. Navigate to the `speaking-agent` folder:
   ```powershell
   cd D:\ISML\ISML_LMS\speaking-agent
   ```

2. Create and activate a Python 3.11 virtual environment:
   ```powershell
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   ```

3. Install production dependencies:
   ```powershell
   pip install -r requirements.txt
   ```

4. Configure environment variables:
   ```powershell
   cp .env.example .env
   ```
   Edit `.env` with your LiveKit Cloud and provider credentials.

---

## 4. Verification & Testing

### Pre-Flight Diagnostic Check
Run the pre-flight verification script to confirm dependencies and configuration:
```powershell
python scripts/verify_environment.py
```

### Running the Test Suite
The service includes 23 unit, security, and integration tests with 100% pass rate:
```powershell
pytest tests -v
```

---

## 5. Running the Worker

### Development Mode (with LiveKit Cloud auto-reload):
```powershell
python app/main.py dev
```

### Production Mode:
```powershell
python app/main.py start
```

### Health & Capacity Diagnostics
The worker includes an internal `HealthService` reporting:
- `active_sessions` count and capacity saturation percentage.
- LiveKit host connection status.
- Average STT, LLM TTFT, and TTS latencies.
- Error counters categorized by provider.

---

## 6. Security & Multi-Tenancy

- **No Hardcoded Secrets:** All credentials use Pydantic `SecretStr` and are masked in logs and string representations.
- **Log Redaction:** `SensitiveDataFilter` automatically intercepts log streams and redacts Bearer JWTs, API keys, passwords, and emails.
- **Strict Tenant Isolation:** Room names are validated against the pattern `speaking_<tenant_id>_<student_id>_<session_id>`. Dispatches without valid tenant boundaries are rejected.
- **Prompt Sanitization:** Ingested speech strings are stripped of control characters and bound to length limits before forwarding to LLM contexts.

---

## 7. Scaling & Capacity Planning

- **Stateless Horizontal Scaling:** Multiple worker instances register under the same `AGENT_NAME` (`isml-speaking-coach`). LiveKit Cloud distributes room jobs across available workers.
- **Worker Limits:** Default `MAX_CONCURRENT_SESSIONS = 50` per worker instance.
- **Memory Safety:** Sessions are deallocated upon disconnection; background reaping handles orphaned or timed-out connections.

---

## 8. Supported Languages

| Language | Code | Default STT Code | Supported Levels |
| :--- | :--- | :--- | :--- |
| **German** | `de` | `de` | CEFR A1, A2, B1, B2, C1, C2 |
| **French** | `fr` | `fr` | CEFR A1, A2, B1, B2, C1, C2 |
| **Spanish** | `es` | `es` | CEFR A1, A2, B1, B2, C1, C2 |
| **Japanese** | `ja` | `ja` | JLPT N5, N4, N3, N2, N1 |
| **English** | `en` | `en-US` | CEFR A1, A2, B1, B2, C1, C2 |

---

## 9. Phase 4 Integration Boundaries

- **LMS Backend (`/backend`):** Authenticates the student, verifies course enrollment, and mints the LiveKit token with `ParticipantMetadata`.
- **Speaking Agent (`/speaking-agent`):** Ingests speech, processes conversational turns, and produces the evaluation scorecard (`SpeakingEvaluationResult`).
- **Database:** All Prisma schema tables remain unchanged; evaluation scores map directly to `SpeakingAIEvaluations`.

