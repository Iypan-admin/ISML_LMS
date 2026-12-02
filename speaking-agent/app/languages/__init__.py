"""Languages package for ISML Speaking Agent."""
from .config import LanguageProfile, LANGUAGE_REGISTRY, get_language_profile
from .prompts import build_system_prompt
from .voice_registry import get_voice_for_language, EDGE_TTS_VOICE_MAP, ELEVENLABS_VOICE_MAP

__all__ = [
    "LanguageProfile",
    "LANGUAGE_REGISTRY",
    "get_language_profile",
    "build_system_prompt",
    "get_voice_for_language",
    "EDGE_TTS_VOICE_MAP",
    "ELEVENLABS_VOICE_MAP",
]

