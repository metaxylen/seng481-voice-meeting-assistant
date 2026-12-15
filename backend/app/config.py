from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Every backend variable from docs/DESIGN.md section 10, with the same lowercase names."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    backend_host: str = "127.0.0.1"
    backend_port: int = 8000
    allowed_origins: str = "http://localhost:3000"
    supported_languages: str = "tr,en"
    max_participants: int = 6
    max_viewers: int = 300
    max_audio_bytes: int = 2_000_000
    max_utterance_seconds: int = 30
    room_ttl_minutes: int = 120
    model_concurrency: int = 1
    mock_models: bool = False
    whisper_backend: str = "faster-whisper"
    whisper_model: str = "small"
    whisper_device: str = "cpu"
    whisper_compute_type: str = "int8"
    translator_backend: str = "nllb"
    nllb_model: str = "facebook/nllb-200-distilled-600M"
    nllb_device: str = "cpu"
    summary_backend: str = "auto"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-4-hydrogen"
    tts_backend: str = "off"
    elevenlabs_api_key: str = ""
    elevenlabs_voice_id: str = "JBFqnCBsd6RMkjVDRZzb"
    elevenlabs_model_id: str = "eleven_flash_v2_5"

    @property
    def allowed_origins_list(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]

    @property
    def supported_language_codes(self) -> list[str]:
        return [c.strip() for c in self.supported_languages.split(",") if c.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
