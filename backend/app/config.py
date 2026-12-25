import platform
import sys
from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

# faster-whisper on Apple Silicon is faster in float32 than in int8 (measured, T-32); int8 is
# the fastest choice on Windows and Linux CPUs.
_APPLE_SILICON = sys.platform == "darwin" and platform.machine() == "arm64"


class Settings(BaseSettings):
    """Every backend variable from docs/DESIGN.md section 10, with the same lowercase names."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    backend_host: str = "127.0.0.1"
    backend_port: int = 8000
    allowed_origins: str = "http://localhost:3000"
    supported_languages: str = "tr,en,de,es,fr"
    max_participants: int = 6
    max_viewers: int = 300
    # Cameras on at once in one room (T-49): a peer-to-peer mesh of 4 fits one laptop's upload.
    max_cameras: int = Field(default=4, ge=1)
    # Translated text chat (T-60): messages per minute per connection, and per-room history.
    chat_per_minute: int = Field(default=20, ge=1)
    max_chat_history: int = Field(default=200, ge=1)
    max_audio_bytes: int = 2_000_000
    max_utterance_seconds: int = 30
    room_ttl_minutes: int = 120
    model_concurrency: int = Field(default=1, ge=1, le=1)  # 0 blocks every utterance; the models are not thread-safe
    mock_models: bool = False
    whisper_backend: str = "faster-whisper"
    whisper_model: str = "small"
    whisper_device: str = "cpu"
    whisper_compute_type: str = "float32" if _APPLE_SILICON else "int8"
    whisper_beam_size: int = 5  # finals; partial captions use beam 1
    whisper_cpu_threads: int = 0
    # "auto": Gemini when GEMINI_API_KEY is set (NLLB is the fallback), else NLLB only.
    # "gemini": same but never silently NLLB-only; "nllb": NLLB only; "mock": test double.
    translator_backend: str = "auto"
    gemini_translate_model: str = "gemini-3.1-flash-lite"
    gemini_translate_timeout_s: float = Field(default=3.0, gt=0)
    # After a Gemini failure (timeout, 429, bad reply) use NLLB for this many seconds.
    gemini_translate_cooldown_s: float = Field(default=15.0, ge=0)
    # Finals are transcribed by Gemini first (Whisper small is ~50% wrong on Turkish speech);
    # "auto"/"gemini": Gemini when a key is set, Whisper otherwise or on failure; "whisper": never.
    stt_backend: str = "auto"
    gemini_stt_model: str = "gemini-transcribe-1"
    gemini_stt_timeout_s: float = Field(default=4.0, gt=0)
    gemini_stt_cooldown_s: float = Field(default=15.0, ge=0)
    nllb_model: str = "facebook/nllb-200-distilled-600M"
    nllb_device: str = "cpu"
    nllb_engine: str = "ctranslate2"
    nllb_ct2_dir: str = "~/.cache/meeting-translate/nllb-200-distilled-600M-ct2-int8"
    nllb_compute_type: str = "int8"
    nllb_beam_size: int = 4
    nllb_threads: int = 4
    warm_up_models: bool = True
    summary_backend: str = "auto"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.1-flash-lite"
    # Live assistant panel (T-41): "auto" uses Gemini when a key is set (and models are not
    # mocked), "gemini" forces it, "mock" runs simple local rules (demos, tests), "off" disables.
    assistant_backend: str = "auto"
    # The saved demo meeting (see app/demo/replay.py): a room that replays a recording.
    demo_room_enabled: bool = True
    demo_room_id: str = "canli-demo"
    tts_backend: str = "off"
    elevenlabs_api_key: str = ""
    elevenlabs_voice_id: str = "JBFqnCBsd6RMkjVDRZzb"
    elevenlabs_model_id: str = "eleven_flash_v2_5"
    # Dubbing (T-45): one voice per speaker, in join order. Default voices George, Sarah,
    # Brian and Charlotte (male, female, male, female). Empty: everyone gets ELEVENLABS_VOICE_ID.
    elevenlabs_dub_voice_ids: str = (
        "JBFqnCBsd6RMkjVDRZzb,EXAVITQu4vr4xnSDxMaL,nPczCjzI2devNBz1zQrb,XB0fDUnXU5powFXDhCwa"
    )

    @property
    def allowed_origins_list(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]

    @property
    def dub_voice_list(self) -> list[str]:
        voices = [v.strip() for v in self.elevenlabs_dub_voice_ids.split(",") if v.strip()]
        return voices or [self.elevenlabs_voice_id]

    @property
    def supported_language_codes(self) -> list[str]:
        return [c.strip() for c in self.supported_languages.split(",") if c.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
