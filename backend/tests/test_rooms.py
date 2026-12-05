import asyncio

import pytest

from app.protocol import ErrorCode
from app.rooms import Room, RoomError, RoomManager, TranscriptEntry


def make_send(box: list):
    async def send(message: dict) -> None:
        box.append(message)

    return send


def failing_send():
    async def send(message: dict) -> None:
        raise RuntimeError("socket closed")

    return send


def add(room: Room, name: str, language: str = "en", box: list | None = None, max_participants: int = 6):
    return room.add_participant(
        name, language, False, make_send([] if box is None else box), max_participants
    )


def test_add_participant_assigns_sequential_ids():
    room = Room("r1")
    assert add(room, "Ada").participant_id == "p_1"
    assert add(room, "Bob").participant_id == "p_2"
    assert [i.participant_id for i in room.participant_infos()] == ["p_1", "p_2"]


def test_duplicate_name_rejected_case_insensitive():
    room = Room("r1")
    add(room, "Doruk")
    with pytest.raises(RoomError) as exc:
        add(room, " doruk ")
    assert exc.value.code == ErrorCode.NAME_TAKEN


def test_room_full_rejected():
    room = Room("r1")
    add(room, "A", max_participants=2)
    add(room, "B", max_participants=2)
    with pytest.raises(RoomError) as exc:
        add(room, "C", max_participants=2)
    assert exc.value.code == ErrorCode.ROOM_FULL


def test_remove_participant_frees_the_name():
    room = Room("r1")
    p = add(room, "Ada")
    room.remove_participant(p.participant_id)
    assert add(room, "Ada").participant_id == "p_2"


def test_remove_unknown_participant_is_noop():
    room = Room("r1")
    add(room, "Ada")
    room.remove_participant("p_99")
    assert len(room.participants) == 1


def test_target_languages_excludes_speaker():
    room = Room("r1")
    speaker = add(room, "A", "tr")
    add(room, "B", "en")
    add(room, "C", "en")
    add(room, "D", "de")
    assert room.target_languages(speaker.participant_id) == {"en", "de"}


def test_broadcast_skips_excluded():
    room = Room("r1")
    box_a, box_b = [], []
    a = add(room, "A", box=box_a)
    add(room, "B", box=box_b)
    asyncio.run(room.broadcast({"type": "x"}, exclude={a.participant_id}))
    assert box_a == []
    assert box_b == [{"type": "x"}]


def test_broadcast_survives_failing_send():
    room = Room("r1")
    box = []
    bad = room.add_participant("Bad", "en", False, failing_send(), 6)
    add(room, "Good", box=box)
    asyncio.run(room.broadcast({"type": "x"}))
    assert box == [{"type": "x"}]
    assert bad.participant_id not in room.participants


def test_manager_get_or_create_returns_same_room():
    manager = RoomManager()
    assert manager.get("r1") is None
    room = manager.get_or_create("r1")
    assert manager.get_or_create("r1") is room
    assert manager.get("r1") is room
    assert len(manager) == 1


def test_cleanup_expired_removes_idle_rooms():
    manager = RoomManager()
    manager.get_or_create("r1").last_activity = 0
    assert manager.cleanup_expired(now=10_000, ttl_minutes=1) == 1
    assert len(manager) == 0


def test_delete_if_empty_keeps_room_with_entries():
    manager = RoomManager()
    room = manager.get_or_create("r1")
    room.entries.append(TranscriptEntry("u1", "p_1", "Ada", "en", "hi", {"tr": "selam"}, 1.0))
    manager.delete_if_empty("r1")
    assert len(manager) == 1
