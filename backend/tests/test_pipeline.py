import asyncio
import base64

from app.config import Settings
from app.pipeline import process_utterance
from app.protocol import UtteranceMessage
from app.rooms import Room, RoomManager
from app.services import Services
from app.stt import MockTranscriber, TranscriptResult
from app.translate import MockTranslator


def b64(data: bytes) -> str:
    return base64.b64encode(data).decode()


def make_msg(audio: bytes = b"hello", duration_ms: int = 1000, utterance_id: str = "u1"):
    return UtteranceMessage(
        type="utterance",
        utterance_id=utterance_id,
        mime_type="audio/webm",
        audio_b64=b64(audio),
        duration_ms=duration_ms,
    )


def make_services(transcriber=None, translator=None, **settings_kwargs) -> Services:
    return Services(
        settings=Settings(mock_models=True, **settings_kwargs),
        rooms=RoomManager(),
        transcriber=transcriber or MockTranscriber(),
        translator=translator or MockTranslator(),
    )


def add(room: Room, name: str, language: str):
    """Add a participant whose send appends to a list; returns (participant, list)."""
    received: list[dict] = []

    async def send(message: dict) -> None:
        received.append(message)

    return room.add_participant(name, language, False, send, 10), received


def run(room, speaker, msg, services):
    asyncio.run(process_utterance(room, speaker, msg, services))


class CountingTranslator:
    def __init__(self):
        self.calls: list[tuple[str, str, str]] = []

    def translate(self, text, source, target):
        self.calls.append((text, source, target))
        return f"[{target}] {text}"


class BoomTranscriber:
    def transcribe(self, audio, mime_type, language):
        raise RuntimeError("model crashed")


class BoomTranslator:
    def translate(self, text, source, target):
        raise RuntimeError("translator crashed")


def test_speaker_gets_transcript_and_other_gets_translation():
    room = Room("demo")
    speaker, speaker_msgs = add(room, "Ayse", "tr")
    _, other_msgs = add(room, "Bob", "en")
    run(room, speaker, make_msg(), make_services())
    assert [m["type"] for m in speaker_msgs] == ["transcript"]
    assert speaker_msgs[0]["text"] == "mock transcript"
    assert [m["type"] for m in other_msgs] == ["translation"]
    got = other_msgs[0]
    assert got["text"] == "[en] mock transcript"
    assert got["translated"] is True
    assert got["source_language"] == "tr"
    assert got["target_language"] == "en"
    assert got["utterance_id"] == "u1"
    assert got["speaker_name"] == "Ayse"


def test_same_language_peer_gets_source_text_untranslated():
    room = Room("demo")
    speaker, _ = add(room, "Ayse", "tr")
    _, peer_msgs = add(room, "Can", "tr")
    run(room, speaker, make_msg(), make_services())
    assert peer_msgs[0]["translated"] is False
    assert peer_msgs[0]["text"] == "mock transcript"


def test_translator_called_once_per_distinct_language():
    room = Room("demo")
    speaker, _ = add(room, "Ayse", "tr")
    add(room, "Bob", "en")
    add(room, "Carl", "en")
    add(room, "Dora", "de")
    translator = CountingTranslator()
    run(room, speaker, make_msg(), make_services(translator=translator))
    assert len(translator.calls) == 2
    assert {call[2] for call in translator.calls} == {"en", "de"}


def test_silence_sends_no_speech_error_to_speaker_only():
    room = Room("demo")
    speaker, speaker_msgs = add(room, "Ayse", "tr")
    _, other_msgs = add(room, "Bob", "en")
    run(room, speaker, make_msg(b"silence"), make_services())
    assert [(m["type"], m["code"]) for m in speaker_msgs] == [("error", "no_speech")]
    assert speaker_msgs[0]["utterance_id"] == "u1"
    assert other_msgs == []


def test_empty_audio_sends_audio_empty_error():
    room = Room("demo")
    speaker, speaker_msgs = add(room, "Ayse", "tr")
    msg = make_msg()
    msg.audio_b64 = ""
    run(room, speaker, msg, make_services())
    assert [(m["type"], m["code"]) for m in speaker_msgs] == [("error", "audio_empty")]
    assert speaker_msgs[0]["utterance_id"] == "u1"


def test_oversized_audio_sends_audio_too_large():
    room = Room("demo")
    speaker, speaker_msgs = add(room, "Ayse", "tr")
    run(room, speaker, make_msg(b"x" * 20), make_services(max_audio_bytes=10))
    assert [(m["type"], m["code"]) for m in speaker_msgs] == [("error", "audio_too_large")]


def test_ended_room_rejects_utterance():
    room = Room("demo")
    room.ended = True
    speaker, speaker_msgs = add(room, "Ayse", "tr")
    run(room, speaker, make_msg(), make_services())
    assert [(m["type"], m["code"]) for m in speaker_msgs] == [("error", "meeting_ended")]


def test_stt_exception_sends_stt_failed():
    room = Room("demo")
    speaker, speaker_msgs = add(room, "Ayse", "tr")
    _, other_msgs = add(room, "Bob", "en")
    run(room, speaker, make_msg(), make_services(transcriber=BoomTranscriber()))
    assert [(m["type"], m["code"]) for m in speaker_msgs] == [("error", "stt_failed")]
    assert other_msgs == []


def test_translation_exception_sends_translation_failed():
    room = Room("demo")
    speaker, speaker_msgs = add(room, "Ayse", "tr")
    _, other_msgs = add(room, "Bob", "en")
    run(room, speaker, make_msg(), make_services(translator=BoomTranslator()))
    assert [m["type"] for m in speaker_msgs] == ["transcript", "error"]
    assert speaker_msgs[1]["code"] == "translation_failed"
    assert other_msgs == []
    assert room.entries == []


def test_disconnected_participant_does_not_break_others():
    room = Room("demo")
    speaker, _ = add(room, "Ayse", "tr")
    broken, _ = add(room, "Bob", "en")

    async def broken_send(message: dict) -> None:
        raise ConnectionError("gone")

    broken.send = broken_send
    _, good_msgs = add(room, "Carl", "en")
    run(room, speaker, make_msg(), make_services())
    assert [m["type"] for m in good_msgs] == ["translation"]


def test_entry_saved_with_all_translations():
    room = Room("demo")
    speaker, _ = add(room, "Ayse", "tr")
    add(room, "Bob", "en")
    run(room, speaker, make_msg(), make_services())
    assert len(room.entries) == 1
    entry = room.entries[0]
    assert entry.translations == {"tr": "mock transcript", "en": "[en] mock transcript"}
    assert entry.source_language == "tr"
    assert entry.source_text == "mock transcript"
    assert entry.speaker_name == "Ayse"


def test_timings_present():
    room = Room("demo")
    speaker, _ = add(room, "Ayse", "tr")
    _, other_msgs = add(room, "Bob", "en")
    run(room, speaker, make_msg(), make_services())
    timings = other_msgs[0]["timings_ms"]
    assert set(timings) == {"stt", "translate", "total"}
    assert all(isinstance(timings[k], int) for k in timings)


class FinalAwareTranscriber:
    """Partials call `transcribe`; the final utterance must call `transcribe_final`."""

    def __init__(self):
        self.calls: list[str] = []

    def transcribe(self, audio, mime_type, language):
        self.calls.append("partial")
        return TranscriptResult("partial text", language, 1.0)

    def transcribe_final(self, audio, mime_type, language):
        self.calls.append("final")
        return TranscriptResult("final text", language, 1.0)


def test_final_utterance_uses_transcribe_final():
    room = Room("demo")
    speaker, speaker_msgs = add(room, "Ayse", "tr")
    stt = FinalAwareTranscriber()
    run(room, speaker, make_msg(), make_services(transcriber=stt))
    assert stt.calls == ["final"]
    assert speaker_msgs[0]["text"] == "final text"
