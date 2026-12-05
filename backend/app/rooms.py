"""In-memory rooms, participants and transcript entries (plain Python, no networking)."""

import time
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


@dataclass
class TranscriptEntry:
    utterance_id: str
    speaker_id: str
    speaker_name: str
    source_language: str
    source_text: str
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
    ended: bool = False
    last_activity: float = field(default_factory=time.time)
    _next_id: int = 1

    def add_participant(
        self, name: str, language: str, tts: bool, send: Send, max_participants: int
    ) -> Participant:
        wanted = name.strip().casefold()
        if any(p.name.strip().casefold() == wanted for p in self.participants.values()):
            raise RoomError(ErrorCode.NAME_TAKEN, "That name is already used in this room.")
        if len(self.participants) >= max_participants:
            raise RoomError(ErrorCode.ROOM_FULL, "This room is full.")
        participant = Participant(f"p_{self._next_id}", name.strip(), language, tts, send)
        self._next_id += 1
        self.participants[participant.participant_id] = participant
        return participant

    def remove_participant(self, participant_id: str) -> None:
        self.participants.pop(participant_id, None)

    def participant_infos(self) -> list[ParticipantInfo]:
        return [
            ParticipantInfo(participant_id=p.participant_id, name=p.name, language=p.language)
            for p in self.participants.values()
        ]

    def target_languages(self, exclude_id: str) -> set[str]:
        return {p.language for pid, p in self.participants.items() if pid != exclude_id}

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
