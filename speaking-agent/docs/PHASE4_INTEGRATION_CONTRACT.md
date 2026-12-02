# ISML Speaking Agent — Phase 4 Integration Contract

This document defines the interface boundary between the **NestJS Backend** (`/backend`) and the **Python Speaking Agent Worker** (`/speaking-agent`).

## 1. Ownership Boundaries

| Responsibility | Owning Component |
| :--- | :--- |
| Student Authentication (JWT verification) | **NestJS Backend** |
| Course Enrollment & Tenant Verification | **NestJS Backend** |
| LiveKit Room Access Token Minting | **NestJS Backend** |
| Real-time WebRTC Voice Ingestion & Egress | **Python Speaking Agent** |
| Conversational AI Reasoning & Multilingual Prompts | **Python Speaking Agent** |
| Audio Turn Transcription & Latency Measurement | **Python Speaking Agent** |
| Session Summary & Metric Aggregation | **Python Speaking Agent** |
| Database Persistence (`SpeakingAudioSubmissions`, `SpeakingAIEvaluations`) | **NestJS Backend** |

---

## 2. Participant Token Metadata Schema

When the student initiates a speaking session via the frontend, NestJS verifies their JWT and generates a LiveKit Room Token. The token's `metadata` field MUST contain a serialized JSON string matching `ParticipantMetadata`:

```json
{
  "student_id": "usr_9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
  "tenant_id": "tnt_amer_college_001",
  "session_id": "sess_8f21e05d-6721-4f81-a8bb-ef15c0a34b22",
  "language": "de",
  "level": "B1",
  "mode": "PERSONAL_PRACTICE",
  "scenario": "ROLEPLAY",
  "activity_id": "act_speaking_01",
  "course_id": "crs_german_b1",
  "lesson_id": "lsn_vocab_food",
  "max_duration_seconds": 900
}
```

### Room Naming Convention
The LiveKit room created by NestJS MUST adhere to the pattern:
`speaking_<tenant_id>_<student_id>_<session_id>`

---

## 3. Post-Session Evaluation Callback Contract

Upon session completion or disconnection, the Speaking Agent sends an authenticated HTTP webhook or RPC call to the NestJS internal endpoint:

**Endpoint:** `POST /api/v1/internal/speaking/evaluations`  
**Headers:**
- `Content-Type: application/json`
- `X-Internal-Secret: <BACKEND_INTERNAL_SECRET>`

### Payload Structure (`SpeakingEvaluationResult`):
```json
{
  "session_id": "sess_8f21e05d-6721-4f81-a8bb-ef15c0a34b22",
  "student_id": "usr_9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
  "tenant_id": "tnt_amer_college_001",
  "pronunciation_score_pct": 87.5,
  "fluency_score_pct": 82.0,
  "grammar_score_pct": 90.0,
  "vocabulary_score_pct": 85.0,
  "accuracy_score_pct": 86.1,
  "cefr_level_estimated": "B1",
  "ai_feedback": "Excellent German fluency in conversational roleplay. Continue focusing on dative/accusative preposition endings.",
  "phonetic_errors": [
    {
      "word": "Reservierung",
      "expected_phonetic": "ʁezɛʁˈviːʁʊŋ",
      "detected_phonetic": "ʁezɛʁˈwiːʁʊŋ",
      "start_time_offset": 12.4,
      "end_time_offset": 13.2,
      "severity": "minor"
    }
  ],
  "total_turns": 8,
  "total_speaking_seconds": 94.5,
  "metadata": {
    "language": "de",
    "mode": "PERSONAL_PRACTICE",
    "scenario": "ROLEPLAY"
  }
}
```

### NestJS Backend Handling:
1. Validates `X-Internal-Secret`.
2. Locates student submission record in `SpeakingAudioSubmissions`.
3. Inserts into `SpeakingAIEvaluations` model in Prisma.
4. Marks `SpeakingAudioSubmissions.evaluationStatus = 'COMPLETED'`.
5. Emits real-time notification to the student's dashboard.

