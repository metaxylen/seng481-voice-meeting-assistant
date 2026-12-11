"""Shared backend services, built once per app and reached through app.state.services."""

from dataclasses import dataclass

from app.config import Settings
from app.rooms import RoomManager
from app.stt import Transcriber, get_transcriber
from app.translate import Translator, get_translator
from app.tts import Synthesizer, get_synthesizer


@dataclass
class Services:
    settings: Settings
    rooms: RoomManager
    transcriber: Transcriber
    translator: Translator
    synthesizer: Synthesizer | None = None  # None when TTS_BACKEND=off


def build_services(settings: Settings) -> Services:
    return Services(
        settings=settings,
        rooms=RoomManager(),
        transcriber=get_transcriber(settings),
        translator=get_translator(settings),
        synthesizer=get_synthesizer(settings),
    )
