"""In-memory rooms, participants and transcript entries (plain Python, no networking)."""

import asyncio
import time
from collections import deque
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field

from app.protocol import ErrorCode, ParticipantInfo

Send = Callable[[dict], Awaitable[None]]


@dataclass
class Participant:
    participant_id: str
    name: str
    language: str
    tts: bool
    send: Send
    viewer: bool = False  # reads captions only (audience phone or the stage)
    stage: bool = False  # the projector page: a viewer that is not counted in the audience
    reaction_times: deque[float] = field(default_factory=deque)  # monotonic, for rate limiting
    # Camera video (T-49): whether this speaker's camera is on, and since when (monotonic), so a
    # late joiner hears the cameras oldest first.
    camera_on: bool = False
    camera_on_at: float = 0.0
    # Microphone state as the speaker last reported it; None until they report (older clients).
    mic_on: bool | None = None
    mic_sent: bool | None = None  # the last state actually relayed to the room
    mic_flush: asyncio.Task | None = None  # trailing relay after a rate-limited change
    # Live partial captions: one transcription per speaker at a time, a minimum gap between
    # them, and the utterances whose final already arrived (their partials are stale).
    partial_busy: bool = False
    partial_last: float = float("-inf")  # monotonic
    finished_ids: deque[str] = field(default_factory=lambda: deque(maxlen=64))


@dataclass
class TranscriptEntry:
    utterance_id: str
    speaker_id: str
    speaker_name: str
    source_language: str
    source_text: str
    translations: dict[str, str]
    ts: float


@dataclass
class ChatEntry:
    """A chat message (T-60) and its translations so far (language -> text; missing = not yet)."""

    chat_id: str
    participant_id: str
    name: str
    source_language: str
    original: str
    translations: dict[str, str]
    ts: float


class RoomError(Exception):
    def __init__(self, code: ErrorCode, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass
class Room:
    room_id: str
    participants: dict[str, Participant] = field(default_factory=dict)
    entries: list[TranscriptEntry] = field(default_factory=list)
    # Text chat (T-60), oldest first, capped at MAX_CHAT_HISTORY.
    chat: list[ChatEntry] = field(default_factory=list)
    chat_next_id: int = 1
    ended: bool = False
    last_activity: float = field(default_factory=time.time)
    # When the room was created: subtitle files (T-47) and the meeting clock (T-48) count from here.
    created_at: float = field(default_factory=time.time)
    _next_id: int = 1
    # Audience counter throttle and reaction batching state (see app/audience.py).
    audience_last_sent: float = 0.0
    audience_task: asyncio.Task | None = None
    reaction_counts: dict[str, int] = field(default_factory=dict)
    reaction_task: asyncio.Task | None = None
    # Live assistant (T-41, see app/assistant.py): rate limit, pending refresh, latest notes.
    live_summary_last: float = float("-inf")
    live_summary_task: asyncio.Task | None = None
    live_summary_entries: int = 0  # transcript length the latest notes were made from
    live_summaries: dict[str, dict] = field(default_factory=dict)  # language -> message

    def add_participant(
        self,
        name: str,
        language: str,
        tts: bool,
        send: Send,
        max_participants: int,
        viewer: bool = False,
        stage: bool = False,
        max_viewers: int | None = None,
    ) -> Participant:
        viewer = viewer or stage
        if not viewer:
            # Viewers (80 phones and the stage) share names like "Guest" and never take a seat.
            wanted = name.strip().casefold()
            if any(
                p.name.strip().casefold() == wanted
                for p in self.participants.values()
                if not p.viewer
            ):
                raise RoomError(ErrorCode.NAME_TAKEN, "That name is already used in this room.")
            if sum(1 for p in self.participants.values() if not p.viewer) >= max_participants:
                raise RoomError(ErrorCode.ROOM_FULL, "This room is full.")
        elif (
            not stage
            and max_viewers is not None
            and sum(1 for p in self.participants.values() if p.viewer and not p.stage)
            >= max_viewers
        ):
            # The stage is never refused: the projector must always work.
            raise RoomError(ErrorCode.ROOM_FULL_VIEWERS, "The audience is full.")
        participant = Participant(
            f"p_{self._next_id}", name.strip(), language, tts and not viewer, send, viewer, stage
        )
        self._next_id += 1
        self.participants[participant.participant_id] = participant
        return participant

    def remove_participant(self, participant_id: str) -> None:
        self.participants.pop(participant_id, None)

    def participant_infos(self) -> list[ParticipantInfo]:
        """The people in the meeting. Viewers are not listed: the audience message counts them."""
        return [
            ParticipantInfo(participant_id=p.participant_id, name=p.name, language=p.language)
            for p in self.participants.values()
            if not p.viewer
        ]

    def has_stage(self) -> bool:
        return any(p.stage for p in self.participants.values())

    def stage_languages(self) -> set[str]:
        """Every language the people in this room read: what the stage can show side by side."""
        return {p.language for p in self.participants.values() if not p.stage}

    def target_languages(self, exclude_id: str) -> set[str]:
        """Languages a new utterance must be translated into (once per language)."""
        languages = {
            p.language
            for pid, p in self.participants.items()
            if pid != exclude_id and not p.stage
        }
        if self.has_stage():
            languages |= self.stage_languages()
        return languages

    def audience_counts(self) -> tuple[int, dict[str, int]]:
        """Viewers (not the stage) in total and per language."""
        by_language: dict[str, int] = {}
        for p in self.participants.values():
            if p.viewer and not p.stage:
                by_language[p.language] = by_language.get(p.language, 0) + 1
        return sum(by_language.values()), by_language

    async def broadcast(self, message: dict, exclude: set[str] | None = None) -> None:
        skip = exclude or set()
        for participant in list(self.participants.values()):
            if participant.participant_id in skip:
                continue
            try:
                await participant.send(message)
            except Exception:  # noqa: BLE001 - one broken socket must not stop the others
                self.remove_participant(participant.participant_id)

    def touch(self) -> None:
        self.last_activity = time.time()


class RoomManager:
    def __init__(self) -> None:
        self._rooms: dict[str, Room] = {}

    def get_or_create(self, room_id: str) -> Room:
        room = self._rooms.get(room_id)
        if room is None:
            room = Room(room_id)
            self._rooms[room_id] = room
        return room

    def get(self, room_id: str) -> Room | None:
        return self._rooms.get(room_id)

    def delete(self, room_id: str) -> None:
        self._rooms.pop(room_id, None)

    def delete_if_empty(self, room_id: str) -> None:
        room = self._rooms.get(room_id)
        if room is not None and not room.participants and not room.entries:
            del self._rooms[room_id]

    def cleanup_expired(self, now: float, ttl_minutes: int) -> int:
        expired = [
            rid
            for rid, room in self._rooms.items()
            if not room.participants and now - room.last_activity > ttl_minutes * 60
        ]
        for rid in expired:
            del self._rooms[rid]
        return len(expired)

    def __len__(self) -> int:
        return len(self._rooms)
