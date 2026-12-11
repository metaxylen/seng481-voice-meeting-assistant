from typing import Any, Protocol

from app.config import Settings

OUTPUT_FORMAT = "mp3_44100_128"


class TtsError(Exception):
    """Text-to-speech failed. Callers treat it as "no audio"; subtitles keep working."""


class Synthesizer(Protocol):
    def synthesize(self, text: str, language: str) -> bytes: ...


class MockSynthesizer:
    """Test double: returns recognisable fake MP3 bytes without any network call."""

    def synthesize(self, text: str, language: str) -> bytes:
        return b"MOCKMP3:" + text.encode()


class ElevenLabsSynthesizer:
    """ElevenLabs text-to-speech with one fixed voice (docs/TECH-NOTES.md section 8)."""

    def __init__(self, api_key: str, voice_id: str, model_id: str) -> None:
        # imported here so that importing app.tts stays cheap and tests need no package
        from elevenlabs.client import ElevenLabs

        self.voice_id = voice_id
        self.model_id = model_id
        self._client: Any = ElevenLabs(api_key=api_key)

    def synthesize(self, text: str, language: str) -> bytes:
        # the model detects the language from the text; empty text would only waste a request
        if text.strip() == "":
            return b""
        try:
            chunks = self._client.text_to_speech.convert(
                voice_id=self.voice_id,
                text=text,
                model_id=self.model_id,
                output_format=OUTPUT_FORMAT,
            )
            return b"".join(chunks)
        except Exception as exc:
            raise TtsError(str(exc)) from exc


def get_synthesizer(settings: Settings) -> Synthesizer | None:
    if settings.tts_backend == "off":
        return None
    if settings.tts_backend == "mock" or settings.mock_models:
        return MockSynthesizer()
    if settings.tts_backend == "elevenlabs" and settings.elevenlabs_api_key:
        return ElevenLabsSynthesizer(
            settings.elevenlabs_api_key,
            settings.elevenlabs_voice_id,
            settings.elevenlabs_model_id,
        )
    return None
