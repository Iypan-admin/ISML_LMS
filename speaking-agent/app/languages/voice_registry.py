"""
Multilingual Voice Registry for ISML Speaking Engine.
Defines verified, language-native voice configurations for the 5 target languages
(German, French, Spanish, Japanese, English) across supported TTS providers.
"""

from typing import Dict, Any, Optional
from app.core.models import TargetLanguage


# Verified voice IDs for ElevenLabs (multilingual models)
ELEVENLABS_VOICE_MAP: Dict[TargetLanguage, str] = {
    TargetLanguage.GERMAN: "ErXwobaYiN019PkySvjV",   # Antoni - Clear, authoritative German
    TargetLanguage.FRENCH: "VR6AewLTigWG4xSOukaG",   # Arnold - Expressive French cadence
    TargetLanguage.SPANISH: "TxGEqnHWrfWFTfGW9XjX",  # Josh - Natural conversational Spanish
    TargetLanguage.JAPANESE: "CYw3kZ02Hs0563khs1Fj", # Dave - Accurate Japanese phonetic articulation
    TargetLanguage.ENGLISH: "21m00Tcm4TlvDq8ikWAM",  # Rachel - Calm, standard English coach
    TargetLanguage.KOREAN: "21m00Tcm4TlvDq8ikWAM",   # Multilingual v2 Korean coach
}

# Verified voice IDs for Cartesia Sonic (sonic-multilingual)
CARTESIA_VOICE_MAP: Dict[TargetLanguage, str] = {
    TargetLanguage.GERMAN: "a0e99841-438c-4a64-b679-ae501e7d6091",
    TargetLanguage.FRENCH: "2ee87190-8f84-4925-97da-e52547f9462c",
    TargetLanguage.SPANISH: "846d35e9-dc05-4526-815c-088f118c7c94",
    TargetLanguage.JAPANESE: "e9035768-f903-4e4b-81f1-3d740c0cb1f8",
    TargetLanguage.ENGLISH: "79a125e8-cd45-4c13-8a67-188112f4dd22",
    TargetLanguage.KOREAN: "79a125e8-cd45-4c13-8a67-188112f4dd22",
}

# Verified voice IDs for Edge-TTS (Microsoft Neural Voices)
EDGE_TTS_VOICE_MAP: Dict[TargetLanguage, str] = {
    TargetLanguage.GERMAN: "de-DE-KillianNeural",               # German (Germany) - Professional Male
    TargetLanguage.FRENCH: "fr-FR-VivienneMultilingualNeural", # French (France) - Native Multilingual Female
    TargetLanguage.SPANISH: "es-ES-AlvaroNeural",               # Spanish (Spain) - Natural Male
    TargetLanguage.JAPANESE: "ja-JP-NanamiNeural",              # Japanese (Japan) - Standard Polite Female
    TargetLanguage.ENGLISH: "en-US-JennyNeural",                # English (US) - Warm Conversational Female
    TargetLanguage.KOREAN: "ko-KR-SunHiNeural",                 # Korean (Korea) - Clear Standard Female
}

# Alternate female/male voices for Edge-TTS
EDGE_TTS_ALTERNATE_VOICE_MAP: Dict[TargetLanguage, str] = {
    TargetLanguage.GERMAN: "de-DE-KatjaNeural",
    TargetLanguage.FRENCH: "fr-FR-DeniseNeural",
    TargetLanguage.SPANISH: "es-ES-ElviraNeural",
    TargetLanguage.JAPANESE: "ja-JP-KeitaNeural",
    TargetLanguage.ENGLISH: "en-US-GuyNeural",
    TargetLanguage.KOREAN: "ko-KR-InJoonNeural",
}

# Verified voices for OpenAI TTS (tts-1)
OPENAI_VOICE_MAP: Dict[TargetLanguage, str] = {
    TargetLanguage.GERMAN: "onyx",
    TargetLanguage.FRENCH: "echo",
    TargetLanguage.SPANISH: "fable",
    TargetLanguage.JAPANESE: "shimmer",
    TargetLanguage.ENGLISH: "alloy",
    TargetLanguage.KOREAN: "nova",
}

# Mock provider voices
MOCK_VOICE_MAP: Dict[TargetLanguage, str] = {
    TargetLanguage.GERMAN: "mock-voice-de",
    TargetLanguage.FRENCH: "mock-voice-fr",
    TargetLanguage.SPANISH: "mock-voice-es",
    TargetLanguage.JAPANESE: "mock-voice-ja",
    TargetLanguage.ENGLISH: "mock-voice-en",
    TargetLanguage.KOREAN: "mock-voice-ko",
}


def get_voice_for_language(
    provider_name: str,
    language: TargetLanguage,
    override_voice: Optional[str] = None,
) -> str:
    """
    Resolves the appropriate language-native voice identifier for a given TTS provider.
    Allows explicit voice override when specified.
    """
    if override_voice and override_voice.strip():
        return override_voice.strip()

    prov = provider_name.lower().replace("-", "_")

    if prov == "elevenlabs":
        return ELEVENLABS_VOICE_MAP.get(language, ELEVENLABS_VOICE_MAP[TargetLanguage.ENGLISH])
    elif prov == "cartesia":
        return CARTESIA_VOICE_MAP.get(language, CARTESIA_VOICE_MAP[TargetLanguage.ENGLISH])
    elif prov in ("edge_tts", "edge"):
        return EDGE_TTS_VOICE_MAP.get(language, EDGE_TTS_VOICE_MAP[TargetLanguage.ENGLISH])
    elif prov == "openai":
        return OPENAI_VOICE_MAP.get(language, OPENAI_VOICE_MAP[TargetLanguage.ENGLISH])
    else:
        return MOCK_VOICE_MAP.get(language, MOCK_VOICE_MAP[TargetLanguage.ENGLISH])

