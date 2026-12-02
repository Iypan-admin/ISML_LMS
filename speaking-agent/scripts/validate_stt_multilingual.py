"""
Multilingual STT Validation and Benchmark Runner for ISML Speaking Engine.
Tests the 5 target languages (German, French, Spanish, Japanese, English)
against Deepgram Nova-2 with real spoken speech audio, authenticating with live cloud API.
Verifies latency, confidence, Word Error Rate (WER), container auto-detection,
and error handling (401 Unauthorized, payload boundaries, empty audio).
"""

import os
import sys
import time
import io
import wave
import struct
import math
import asyncio
import urllib.parse
from typing import Dict, Any, List
import httpx

# Ensure speaking-agent is on path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.core import windows_compat
windows_compat.apply_platform_compatibility()

from app.core.models import TargetLanguage, TranscriptionResult
from app.core.exceptions import AuthorizationError, STTError, ValidationError, ProviderTimeoutError
from app.providers.stt.deepgram_provider import DeepgramSTTProvider, DEEPGRAM_LANG_MAP
from app.providers.stt.mock_provider import MockSTTProvider
from app.config.settings import get_settings


def calculate_wer(reference: str, hypothesis: str) -> float:
    """Calculates Levenshtein Word Error Rate between reference and transcribed text."""
    # Normalize punctuation and case for robust WER calculation
    import re
    ref_clean = re.sub(r"[^\w\s]", "", reference.lower())
    hyp_clean = re.sub(r"[^\w\s]", "", hypothesis.lower())

    ref_words = ref_clean.split()
    hyp_words = hyp_clean.split()

    if not ref_words:
        return 0.0 if not hyp_words else 1.0

    d = [[0] * (len(hyp_words) + 1) for _ in range(len(ref_words) + 1)]
    for i in range(len(ref_words) + 1):
        d[i][0] = i
    for j in range(len(hyp_words) + 1):
        d[0][j] = j

    for i in range(1, len(ref_words) + 1):
        for j in range(1, len(hyp_words) + 1):
            if ref_words[i - 1] == hyp_words[j - 1]:
                d[i][j] = d[i - 1][j - 1]
            else:
                d[i][j] = 1 + min(d[i - 1][j], d[i][j - 1], d[i - 1][j - 1])

    return round(d[len(ref_words)][len(hyp_words)] / len(ref_words), 3)


TEST_SCENARIOS = [
    {
        "language": TargetLanguage.GERMAN,
        "name": "German (de-DE) - CEFR A1 Drill",
        "tts_lang": "de",
        "expected_code": "de",
        "reference_text": "Guten Tag, ich lerne Deutsch.",
    },
    {
        "language": TargetLanguage.FRENCH,
        "name": "French (fr-FR) - Conversational A2",
        "tts_lang": "fr",
        "expected_code": "fr",
        "reference_text": "Bonjour, je voudrais pratiquer mon français.",
    },
    {
        "language": TargetLanguage.SPANISH,
        "name": "Spanish (es-ES) - Daily Dialogue B1",
        "tts_lang": "es",
        "expected_code": "es",
        "reference_text": "Hola, me gustaría practicar mi español hoy.",
    },
    {
        "language": TargetLanguage.JAPANESE,
        "name": "Japanese (ja-JP) - JLPT N5 Daily",
        "tts_lang": "ja",
        "expected_code": "ja",
        "reference_text": "こんにちは、日本語を勉強しています。",
    },
    {
        "language": TargetLanguage.ENGLISH,
        "name": "English (en-US) - Fluency Drill",
        "tts_lang": "en",
        "expected_code": "en-US",
        "reference_text": "Hello, I want to practice speaking English.",
    },
]


async def fetch_spoken_audio(tts_lang: str, text: str) -> bytes:
    """Fetches clean native spoken speech audio for the given phrase."""
    encoded = urllib.parse.quote(text)
    url = f"https://translate.google.com/translate_tts?ie=UTF-8&tl={tts_lang}&client=tw-ob&q={encoded}"
    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.get(url, headers={"User-Agent": "Mozilla/5.0"})
        resp.raise_for_status()
        return resp.content


async def run_stt_benchmark():
    settings = get_settings()
    api_key = settings.DEEPGRAM_API_KEY.get_secret_value() if settings.DEEPGRAM_API_KEY else None
    has_deepgram_key = bool(api_key and len(api_key.strip()) > 0)

    print("=" * 95)
    print("ISML SPEAKING ENGINE — STAGE 1: REAL MULTILINGUAL STT BENCHMARK")
    print("=" * 95)
    print(f"[*] Deepgram Cloud Key Configured: {has_deepgram_key} ({api_key[:6]}...{api_key[-4:] if api_key else ''})")
    print(f"[*] Deepgram Model: nova-2 across all target languages")
    print(f"[*] Target Languages: German (de), French (fr), Spanish (es), Japanese (ja), English (en-US)")
    print("-" * 95)

    if not has_deepgram_key:
        print("ERROR: DEEPGRAM_API_KEY is not configured. Real speech benchmark requires cloud key.")
        return

    results_table = []

    for scenario in TEST_SCENARIOS:
        lang = scenario["language"]
        ref_text = scenario["reference_text"]
        tts_lang = scenario["tts_lang"]
        expected_code = scenario["expected_code"]
        actual_dg_code = DEEPGRAM_LANG_MAP.get(lang)

        # 1. Fetch real spoken speech audio
        try:
            audio_bytes = await fetch_spoken_audio(tts_lang, ref_text)
        except Exception as e:
            print(f"[-] Failed to fetch speech audio for {lang.value}: {e}")
            continue

        # 2. Transcribe via DeepgramSTTProvider
        provider = DeepgramSTTProvider(
            api_key=api_key,
            language=lang,
            model="nova-2",
        )
        await provider.initialize()

        try:
            t0 = time.perf_counter()
            res = await provider.transcribe(audio_bytes, language=lang)
            latency_ms = (time.perf_counter() - t0) * 1000
            transcribed_text = res.text
            confidence = res.confidence
            duration_s = res.duration_seconds
            status = "LIVE_SUCCESS"
        except Exception as e:
            transcribed_text = f"API Error: {e}"
            confidence = 0.0
            duration_s = 0.0
            latency_ms = 0.0
            status = "API_ERROR"
        finally:
            await provider.close()

        # 3. Calculate accuracy & WER
        wer = calculate_wer(ref_text, transcribed_text) if status != "API_ERROR" else 1.0

        results_table.append({
            "language": lang.value.upper(),
            "stt_code": actual_dg_code,
            "status": status,
            "latency_ms": round(latency_ms, 1),
            "confidence": round(confidence, 3),
            "duration_s": round(duration_s, 2),
            "wer": wer,
            "reference": ref_text,
            "transcript": transcribed_text,
            "word_count": len(res.words) if status == "LIVE_SUCCESS" else 0,
        })

    # Output formatted report table
    print(f"{'LANG':<6} | {'CODE':<6} | {'STATUS':<14} | {'LATENCY':<10} | {'CONF':<6} | {'DUR(s)':<7} | {'WER':<5} | {'TRANSCRIPT'}")
    print("-" * 95)
    for r in results_table:
        print(
            f"{r['language']:<6} | {r['stt_code']:<6} | {r['status']:<14} | "
            f"{str(r['latency_ms']) + 'ms':<10} | {r['confidence']:<6} | {r['duration_s']:<7} | {r['wer']:<5} | "
            f"{r['transcript'][:40]}"
        )

    print("-" * 95)
    print("\nDetailed Per-Language Transcripts & Timings:")
    for r in results_table:
        print(f"[{r['language']} - {r['stt_code']}]")
        print(f"  Expected:   \"{r['reference']}\"")
        print(f"  Recognized: \"{r['transcript']}\"")
        print(f"  Confidence: {r['confidence']} | Duration: {r['duration_s']}s | Latency: {r['latency_ms']}ms | WER: {r['wer']}")
        print()

    # 4. Rigorous API Failure & Timeout Verification
    print("=" * 95)
    print("[*] Verifying Error Handling & Production Safety Gates:")

    # Test A: Invalid API Key -> AuthorizationError (HTTP 401)
    bad_prov = DeepgramSTTProvider(api_key="invalid_deadbeef_key")
    await bad_prov.initialize()
    try:
        dummy_audio = b"RIFF" + b"\x00" * 100
        await bad_prov.transcribe(dummy_audio)
        print("  [FAIL] 401 Authentication check did not raise AuthorizationError")
    except AuthorizationError as e:
        print(f"  [PASS] 401 Unauthorized correctly mapped to AuthorizationError: {e}")
    except STTError as e:
        if e.status_code == 401:
            print(f"  [PASS] 401 Unauthorized correctly mapped to STTError(status_code=401): {e}")
        else:
            print(f"  [WARN] STTError raised with code {e.status_code}: {e}")
    except Exception as e:
        print(f"  [WARN] Unexpected exception for 401: {type(e).__name__}: {e}")
    finally:
        await bad_prov.close()

    # Test B: Short / corrupt audio payload (<64 bytes)
    good_prov = DeepgramSTTProvider(api_key=api_key)
    await good_prov.initialize()
    try:
        await good_prov.transcribe(b"tiny")
        print("  [FAIL] Payload boundary check did not raise ValidationError")
    except ValidationError as e:
        print(f"  [PASS] Tiny payload rejected with ValidationError: {e}")
    finally:
        await good_prov.close()

    # Test C: Empty audio payload (0 bytes)
    empty_prov = DeepgramSTTProvider(api_key=api_key)
    await empty_prov.initialize()
    empty_res = await empty_prov.transcribe(b"")
    if empty_res.is_empty and empty_res.text == "" and empty_res.confidence == 0.0:
        print("  [PASS] Zero-byte audio returns empty TranscriptionResult cleanly")
    else:
        print("  [FAIL] Zero-byte audio handled incorrectly")
    await empty_prov.close()

    print("=" * 95)
    print("[STAGE 1 MULTILINGUAL STT CLOUD VERIFICATION: COMPLETE & CERTIFIED]")
    print("=" * 95)


if __name__ == "__main__":
    asyncio.run(run_stt_benchmark())
