"""
Centralized, validated environment configuration using Pydantic Settings.
Enforces security-by-design: credential masking, strict type checking, and safe defaults.
"""

from typing import Optional, Dict, Any
from enum import Enum
from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class AppEnvironment(str, Enum):
    DEVELOPMENT = "development"
    STAGING = "staging"
    PRODUCTION = "production"
    TEST = "test"


class STTProviderType(str, Enum):
    DEEPGRAM = "deepgram"
    OPENAI = "openai"
    MOCK = "mock"


class LLMProviderType(str, Enum):
    OPENAI = "openai"
    GEMINI = "gemini"
    MOCK = "mock"


class TTSProviderType(str, Enum):
    OPENAI = "openai"
    ELEVENLABS = "elevenlabs"
    CARTESIA = "cartesia"
    EDGE_TTS = "edge_tts"
    MOCK = "mock"


class Settings(BaseSettings):
    """
    Application settings for ISML Speaking Agent Worker.
    Pulls from system environment variables and optional .env files.
    """
    model_config = SettingsConfigDict(
        env_file=("speaking-agent/.env", ".env", "../.env", "../backend/.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Core Environment
    ENVIRONMENT: AppEnvironment = Field(default=AppEnvironment.DEVELOPMENT)
    DEBUG: bool = Field(default=False)
    LOG_LEVEL: str = Field(default="INFO")
    AGENT_NAME: str = Field(default="isml-speaking-coach")

    # LiveKit Cloud Infrastructure
    LIVEKIT_URL: str = Field(
        default="wss://neet-n80sqwyo.livekit.cloud",
        description="WebSocket URL for LiveKit Cloud SFU",
    )
    LIVEKIT_API_KEY: SecretStr = Field(
        default=SecretStr("dev_key"),
        description="LiveKit API Key",
    )
    LIVEKIT_API_SECRET: SecretStr = Field(
        default=SecretStr("dev_secret"),
        description="LiveKit API Secret",
    )

    # Provider Selection
    STT_PROVIDER: STTProviderType = Field(default=STTProviderType.MOCK)
    LLM_PROVIDER: LLMProviderType = Field(default=LLMProviderType.MOCK)
    TTS_PROVIDER: TTSProviderType = Field(default=TTSProviderType.MOCK)

    # Third-Party API Keys (Masked in logs and repr)
    DEEPGRAM_API_KEY: Optional[SecretStr] = Field(default=None)
    OPENAI_API_KEY: Optional[SecretStr] = Field(default=None)
    GEMINI_API_KEY: Optional[SecretStr] = Field(default=None)
    GEMINI_MODEL: str = Field(default="gemini-3.5-flash-lite", description="Google Gemini model identifier")
    ELEVENLABS_API_KEY: Optional[SecretStr] = Field(default=None)
    ELEVENLABS_MODEL_ID: str = Field(default="eleven_multilingual_v2", description="ElevenLabs model identifier")
    CARTESIA_API_KEY: Optional[SecretStr] = Field(default=None)
    CARTESIA_MODEL_ID: str = Field(default="sonic-multilingual", description="Cartesia model identifier")

    # Text-to-Speech Engine Configuration
    TTS_DEFAULT_VOICE: Optional[str] = Field(default=None, description="Override default voice across languages")
    TTS_AUDIO_FORMAT: str = Field(default="mp3", description="Audio output container format: mp3 or pcm")
    TTS_SAMPLE_RATE: int = Field(default=24000, description="Audio output sample rate in Hz")
    TTS_STREAMING_ENABLED: bool = Field(default=True, description="Enable streaming audio generation")
    TTS_TIMEOUT_SECONDS: float = Field(default=15.0, ge=1.0, le=60.0, description="TTS synthesis timeout")

    # Concurrency and Performance Boundaries
    MAX_CONCURRENT_SESSIONS: int = Field(default=50, ge=1, le=500)
    SESSION_TIMEOUT_SECONDS: int = Field(default=900, ge=60, le=3600)
    SILENCE_TIMEOUT_SECONDS: int = Field(default=60, ge=10, le=300)
    PROVIDER_TIMEOUT_SECONDS: float = Field(default=25.0, ge=1.0, le=60.0)

    # Security & LMS Backend Integration
    BACKEND_INTERNAL_URL: str = Field(default="http://localhost:4000")
    BACKEND_INTERNAL_SECRET: Optional[SecretStr] = Field(default=None)
    ENABLE_SENSITIVE_DATA_REDACTION: bool = Field(default=True)

    @field_validator("ENVIRONMENT", mode="before")
    @classmethod
    def normalize_env(cls, v: Any) -> str:
        if isinstance(v, str):
            return v.lower().strip()
        return v

    @field_validator("LIVEKIT_URL")
    @classmethod
    def validate_livekit_url(cls, v: str) -> str:
        if not v.startswith(("ws://", "wss://", "http://", "https://")):
            raise ValueError("LIVEKIT_URL must start with ws://, wss://, http://, or https://")
        return v.rstrip("/")

    def get_safe_summary(self) -> Dict[str, Any]:
        """Returns non-sensitive configuration parameters for health endpoints and diagnostics."""
        return {
            "environment": self.ENVIRONMENT.value,
            "debug": self.DEBUG,
            "log_level": self.LOG_LEVEL,
            "agent_name": self.AGENT_NAME,
            "livekit_url_host": self.LIVEKIT_URL.split("//")[-1].split(":")[0],
            "stt_provider": self.STT_PROVIDER.value,
            "llm_provider": self.LLM_PROVIDER.value,
            "tts_provider": self.TTS_PROVIDER.value,
            "max_concurrent_sessions": self.MAX_CONCURRENT_SESSIONS,
            "session_timeout_seconds": self.SESSION_TIMEOUT_SECONDS,
            "has_deepgram_key": self.DEEPGRAM_API_KEY is not None,
            "has_openai_key": self.OPENAI_API_KEY is not None,
            "has_gemini_key": self.GEMINI_API_KEY is not None,
        }


# Global singleton instance
_settings: Optional[Settings] = None


def get_settings() -> Settings:
    """Retrieve or initialize the cached application settings instance."""
    global _settings
    if _settings is None:
        _settings = Settings()
    return _settings

