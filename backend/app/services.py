"""Shared backend services, built once per app and reached through app.state.services."""

from dataclasses import dataclass

from app.config import Settings
from app.demo.replay import DemoReplayer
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
    demo: DemoReplayer | None = None  # the saved demo meeting; None when DEMO_ROOM_ENABLED=0


def build_services(settings: Settings) -> Services:
    rooms = RoomManager()
    return Services(
        settings=settings,
        rooms=rooms,
        transcriber=get_transcriber(settings),
        translator=get_translator(settings),
        synthesizer=get_synthesizer(settings),
        demo=DemoReplayer(rooms, settings.demo_room_id) if settings.demo_room_enabled else None,
    )
