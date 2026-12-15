import re
from collections.abc import Sequence
from typing import Any, Protocol

from app.config import Settings

OUTPUT_FORMAT = "mp3_44100_128"


def voice_for_speaker(participant_id: str, voices: Sequence[str]) -> str | None:
    """The dubbing voice for one speaker (T-45): stable for the whole meeting.

    Participant ids are numbered in join order ("p_1", "p_2", ...), so the first person gets
    the first voice, the second the second, and the list wraps around after that.
    """
    if not voices:
        return None
    match = re.search(r"(\d+)$", participant_id)
    index = int(match.group(1)) - 1 if match else sum(map(ord, participant_id))
    return voices[index % len(voices)]


class TtsError(Exception):
    """Text-to-speech failed. Callers treat it as "no audio"; subtitles keep working."""


class Synthesizer(Protocol):
    def synthesize(self, text: str, language: str, voice_id: str | None = None) -> bytes: ...


class MockSynthesizer:
    """Test double: returns recognisable fake MP3 bytes without any network call."""

    def __init__(self) -> None:
        self.voices: list[str | None] = []  # the voice asked for in each call, for tests

    def synthesize(self, text: str, language: str, voice_id: str | None = None) -> bytes:
        self.voices.append(voice_id)
        return b"MOCKMP3:" + text.encode()


class ElevenLabsSynthesizer:
    """ElevenLabs text-to-speech (docs/TECH-NOTES.md section 8).

    `voice_id` is the default voice; `synthesize` can ask for another one per call (T-45).
    """

    def __init__(self, api_key: str, voice_id: str, model_id: str) -> None:
        # imported here so that importing app.tts stays cheap and tests need no package
        from elevenlabs.client import ElevenLabs

        self.voice_id = voice_id
        self.model_id = model_id
        self._client: Any = ElevenLabs(api_key=api_key)

    def synthesize(self, text: str, language: str, voice_id: str | None = None) -> bytes:
        # the model detects the language from the text; empty text would only waste a request
        if text.strip() == "":
            return b""
        try:
            chunks = self._client.text_to_speech.convert(
                voice_id=voice_id or self.voice_id,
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
