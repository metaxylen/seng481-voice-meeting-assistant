"""The saved demo meeting: a recording replayed in a room, with no model or TTS calls.

The room (default "canli-demo") shows five virtual speakers. While at least one real client
is in it, the recording plays in a loop and sends exactly the normal protocol messages
(participants, speaking, translation, tts_audio) from the files in this folder. When the last
real client leaves, the virtual speakers leave too. See scripts/build_demo_recording.py.
"""

import asyncio
import base64
import json
import logging
import time
from dataclasses import dataclass, field
from pathlib import Path

from app.protocol import (
    SpeakingStatusMessage,
    Timings,
    TranslationMessage,
    TtsAudioMessage,
    to_json,
)
from app.rooms import Participant, Room, RoomManager, TranscriptEntry

logger = logging.getLogger(__name__)

DEMO_DIR = Path(__file__).parent
AUDIO_DIR = DEMO_DIR / "audio"
GRACE_S = 3.0  # a room nobody joined (a refused join) is cleaned up after this
ROUND_PAUSE_S = 6.0
# Shown as the latency of a recorded caption: plausible numbers, nothing is measured.
TIMINGS = Timings(stt=620, translate=240, total=900)


async def _nobody(_message: dict) -> None:
    """Virtual speakers listen to nothing."""


@dataclass(frozen=True)
class Turn:
    speaker: str
    language: str
    texts: dict[str, str]
    duration_s: float
    gap_s: float
    audio_s: dict[str, float] = field(default_factory=dict)  # clip length by "orig" or language


class Recording:
    def __init__(self, path: Path = DEMO_DIR / "recording.json", audio_dir: Path = AUDIO_DIR):
        data = json.loads(path.read_text(encoding="utf-8"))
        self.room_id: str = data["room_id"]
        self.speakers: list[dict] = data["speakers"]
        self.turns = [
            Turn(t["speaker"], t["language"], t["texts"], t["duration_s"], t["gap_s"], t.get("audio_s", {}))
            for t in data["turns"]
        ]
        self._audio_dir = audio_dir
        self._cache: dict[str, str] = {}

    def audio_b64(self, turn_index: int, kind: str) -> str | None:
        """Base64 of the saved mp3 of one turn: kind is a language (dub) or "orig"."""
        name = f"{turn_index:02d}_{kind}.mp3"
        if name not in self._cache:
            file = self._audio_dir / name
            if not file.exists():
                return None
            self._cache[name] = base64.b64encode(file.read_bytes()).decode()
        return self._cache[name]


class DemoReplayer:
    def __init__(self, rooms: RoomManager, room_id: str, recording: Recording | None = None):
        self.rooms = rooms
        self.room_id = room_id
        self.recording = recording or Recording()
        self._tasks: dict[str, asyncio.Task] = {}

    def is_demo(self, room: Room) -> bool:
        return room.room_id == self.room_id

    def prepare(self, room: Room) -> None:
        """Called right after a room is looked up for a join: seats the virtual speakers and
        starts the replay. Synchronous, so the real joiner is added before the loop can look."""
        if not self.is_demo(room) or room.ended:
            return
        if not any(p.participant_id.startswith("demo_") for p in room.participants.values()):
            if not self._real(room):  # a fresh session: a clean transcript and meeting clock
                room.entries.clear()
                room.created_at = time.time()
            for s in self.recording.speakers:
                room.participants[s["participant_id"]] = Participant(
                    s["participant_id"], s["name"], s["language"], False, _nobody
                )
        task = self._tasks.get(room.room_id)
        if task is None or task.done():
            self._tasks[room.room_id] = asyncio.create_task(self._run(room))

    def seats_taken(self, room: Room) -> int:
        """Seats the virtual speakers hold: real people may still fill the whole room."""
        return len(room.participants) - len(self._real(room)) if self.is_demo(room) else 0

    @staticmethod
    def _real(room: Room) -> list[Participant]:
        return [p for p in room.participants.values() if not p.participant_id.startswith("demo_")]

    def _stop(self, room: Room) -> None:
        for pid in [p for p in room.participants if p.startswith("demo_")]:
            room.remove_participant(pid)
        room.entries.clear()
        self._tasks.pop(room.room_id, None)
        self.rooms.delete_if_empty(room.room_id)

    async def _sleep(self, room: Room, seconds: float) -> bool:
        """Sleep; False when the meeting is over or the last real client left."""
        end = time.monotonic() + seconds
        while time.monotonic() < end:
            if room.ended or not self._real(room):
                return False
            await asyncio.sleep(min(0.2, max(0.0, end - time.monotonic())))
        return True

    async def _run(self, room: Room) -> None:
        try:
            if not self._real(room):
                await asyncio.sleep(GRACE_S)
            round_no = 0
            while self._real(room) and not room.ended:
                round_no += 1
                room.entries.clear()
                if not await self._play_round(room, round_no):
                    break
                if not await self._sleep(room, ROUND_PAUSE_S):
                    break
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("demo replay failed")
        finally:
            self._stop(room)

    async def _play_round(self, room: Room, round_no: int) -> bool:
        rec = self.recording
        for index, turn in enumerate(rec.turns):
            speaker = room.participants.get(
                next(s["participant_id"] for s in rec.speakers if s["name"] == turn.speaker)
            )
            if speaker is None:
                return False
            # One timeline per turn: speaking on, caption and voice at the same moment, speaking
            # stays on while the clip plays, then off and a short gap before the next turn.
            await self._broadcast_speaking(room, speaker, True)
            await self._deliver(room, speaker, index, turn, f"demo-{round_no}-{index}")
            ok = await self._sleep(room, self._hold(room, turn))
            await self._broadcast_speaking(room, speaker, False)
            if not ok or not await self._sleep(room, turn.gap_s):
                return False
        return True

    def _hold(self, room: Room, turn: Turn) -> float:
        """How long the speaker stays "speaking": the longest clip a read-aloud listener is
        hearing for this turn (their dub, or the original for the speaker's language), and at
        least the original. The caption and the voice arrive together at the start, so the
        speaking light, caption and sound all end together and the next turn starts after."""
        clips = [
            turn.audio_s.get("orig" if p.language == turn.language else p.language, 0.0)
            for p in self._real(room)
            if p.tts and not p.stage
        ]
        return max([turn.duration_s, *clips])

    async def _broadcast_speaking(self, room: Room, speaker: Participant, active: bool) -> None:
        message = SpeakingStatusMessage(
            participant_id=speaker.participant_id, name=speaker.name, active=active
        )
        skip = {
            p.participant_id
            for p in room.participants.values()
            if p.viewer and not p.stage  # audience phones do not get speaking, as for live speakers
        }
        await room.broadcast(to_json(message), exclude=skip)

    async def _deliver(
        self, room: Room, speaker: Participant, index: int, turn: Turn, utterance_id: str
    ) -> None:
        ts = time.time()
        source = turn.texts[turn.language]
        room.entries.append(
            TranscriptEntry(
                utterance_id=utterance_id,
                speaker_id=speaker.participant_id,
                speaker_name=speaker.name,
                source_language=turn.language,
                source_text=source,
                translations=dict(turn.texts),
                ts=ts,
            )
        )
        room.touch()
        voices = self.recording.speakers
        voice = next(s["voice"] for s in voices if s["name"] == turn.speaker)

        def caption(language: str) -> dict:
            translated = language != turn.language and language in turn.texts
            return to_json(
                TranslationMessage(
                    utterance_id=utterance_id,
                    speaker_id=speaker.participant_id,
                    speaker_name=speaker.name,
                    source_language=turn.language,
                    target_language=language,
                    source_text=source,
                    text=turn.texts.get(language, source),
                    translated=translated,
                    ts=ts,
                    timings_ms=TIMINGS,
                )
            )

        stage_languages = room.stage_languages() - {turn.language} or {turn.language}
        audio_jobs: list[tuple[Participant, dict]] = []
        for p in self._real(room):
            if p.stage:
                for language in sorted(stage_languages):
                    await self._send(p, caption(language))
                continue
            await self._send(p, caption(p.language))
            if p.tts:
                # Same language as the speaker: nothing to dub, so play the original speech.
                same = p.language == turn.language
                audio = self.recording.audio_b64(index, "orig" if same else p.language)
                if audio is not None:
                    audio_jobs.append(
                        (
                            p,
                            to_json(
                                TtsAudioMessage(
                                    utterance_id=utterance_id,
                                    mime_type="audio/mpeg",
                                    audio_b64=audio,
                                    speaker_id=speaker.participant_id,
                                    voice=None if same else voice,
                                )
                            ),
                        )
                    )
        for p, message in audio_jobs:
            await self._send(p, message)

    @staticmethod
    async def _send(participant: Participant, message: dict) -> None:
        try:
            await participant.send(message)
        except Exception:  # noqa: BLE001 - a closed socket is normal
            logger.debug("demo send to %s failed", participant.participant_id)
