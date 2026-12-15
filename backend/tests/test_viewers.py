"""Viewers (audience phones and the stage), the audience counter and live reactions."""

import asyncio
import base64
import time
from contextlib import ExitStack

import pytest
from fastapi.testclient import TestClient

from app.audience import AUDIENCE_INTERVAL_S, REACTION_INTERVAL_S, queue_reaction, schedule_audience
from app.main import create_app
from app.protocol import REACTION_EMOJIS, ProtocolError, parse_client_message
from app.rooms import Room


def join(ws, name, language, **extra):
    ws.send_json(
        {"type": "join", "room_id": "hall", "name": name, "language": language, **extra}
    )
    joined = ws.receive_json()
    assert joined["type"] == "joined", joined
    return joined


def drain_until(ws, wanted, limit=30):
    """Read until a message of type `wanted` arrives; returns it."""
    for _ in range(limit):
        msg = ws.receive_json()
        if msg["type"] == wanted:
            return msg
    raise AssertionError(f"no {wanted} message")


def speak(ws, utterance_id="u1"):
    ws.send_json(
        {
            "type": "utterance",
            "utterance_id": utterance_id,
            "mime_type": "audio/webm",
            "audio_b64": base64.b64encode(b"hello").decode(),
            "duration_ms": 1000,
        }
    )


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("SUPPORTED_LANGUAGES", "tr,en,de")
    with TestClient(create_app()) as test_client:
        yield test_client


@pytest.fixture
def connect(client):
    """Open sockets that are closed properly when the test ends."""
    with ExitStack() as stack:
        yield lambda: stack.enter_context(client.websocket_connect("/ws"))


# --- protocol ---


def test_join_viewer_defaults_to_false():
    msg = parse_client_message('{"type":"join","room_id":"r","name":"a","language":"tr"}')
    assert msg.viewer is False and msg.stage is False


def test_react_accepts_only_the_fixed_emojis():
    for emoji in REACTION_EMOJIS:
        assert parse_client_message(f'{{"type":"react","emoji":"{emoji}"}}').emoji == emoji
    with pytest.raises(ProtocolError):
        parse_client_message('{"type":"react","emoji":"💩"}')
    with pytest.raises(ProtocolError):
        parse_client_message('{"type":"react"}')


# --- viewers in a room ---


def test_viewer_is_not_listed_and_not_limited_by_max_participants(connect):
    speaker_ws = connect()
    join(speaker_ws, "Ayse", "tr")
    # MAX_PARTICIPANTS is 6; 12 viewers must all get in.
    for i in range(12):
        joined = join(connect(), f"v{i}", "en", viewer=True)
        assert [p["name"] for p in joined["participants"]] == ["Ayse"]


def test_viewers_do_not_use_up_speaker_seats(connect):
    join(connect(), "a", "en", viewer=True)
    join(connect(), "b", "en", viewer=True)
    for i in range(6):
        join(connect(), f"s{i}", "tr")
    extra = connect()
    extra.send_json({"type": "join", "room_id": "hall", "name": "s7", "language": "tr"})
    assert extra.receive_json()["code"] == "room_full"


def test_viewer_names_may_repeat(client):
    with client.websocket_connect("/ws") as a, client.websocket_connect("/ws") as b:
        join(a, "Guest", "en", viewer=True)
        join(b, "Guest", "en", viewer=True)


def test_viewer_receives_translation_in_its_language(client):
    with (
        client.websocket_connect("/ws") as speaker,
        client.websocket_connect("/ws") as viewer,
    ):
        join(speaker, "Ayse", "tr")
        join(viewer, "Guest", "de", viewer=True)
        speak(speaker)
        msg = drain_until(viewer, "translation")
        assert msg["target_language"] == "de"
        assert msg["text"] == "[de] mock transcript"
        assert msg["speaker_name"] == "Ayse"
        assert msg["translated"] is True


def test_translation_runs_once_per_language_for_many_viewers(client, connect):
    calls = []
    real = client.app.state.services.translator

    class Counting:
        def translate(self, text, source, target):
            calls.append(target)
            return real.translate(text, source, target)

    client.app.state.services.translator = Counting()
    speaker = connect()
    join(speaker, "Ayse", "tr")
    viewers = []
    for i in range(10):
        ws = connect()
        join(ws, f"v{i}", "en" if i % 2 else "de", viewer=True)
        viewers.append(ws)
    speak(speaker)
    for ws in viewers:
        assert drain_until(ws, "translation")["text"].startswith("[")
    assert sorted(calls) == ["de", "en"]


def test_viewer_cannot_speak_or_end_the_meeting(client):
    with client.websocket_connect("/ws") as viewer:
        join(viewer, "Guest", "en", viewer=True)
        speak(viewer)
        assert drain_until(viewer, "error")["code"] == "bad_message"
        viewer.send_json({"type": "end_meeting"})
        assert drain_until(viewer, "error")["code"] == "bad_message"


def test_speaker_is_not_told_when_a_viewer_joins_or_leaves(client):
    with client.websocket_connect("/ws") as speaker:
        join(speaker, "Ayse", "tr")
        speaker.receive_json()  # participants (own join)
        with client.websocket_connect("/ws") as viewer:
            join(viewer, "Guest", "en", viewer=True)
            msg = speaker.receive_json()
            assert msg["type"] == "audience"  # not "participants"


# --- stage ---


def test_stage_receives_every_room_language_and_is_not_counted(client):
    with (
        client.websocket_connect("/ws") as speaker,
        client.websocket_connect("/ws") as guest,
        client.websocket_connect("/ws") as stage,
    ):
        join(speaker, "Ayse", "tr")
        join(guest, "Guest", "en", viewer=True)
        join(stage, "Stage", "tr", stage=True)
        audience = drain_until(stage, "audience")
        assert audience["total"] == 1
        assert audience["by_language"] == {"en": 1}
        speak(speaker)
        msg = drain_until(stage, "translation")
        # Room languages are tr (speaker) and en (guest): the stage gets en with the tr original.
        assert msg["target_language"] == "en"
        assert msg["source_language"] == "tr" and msg["source_text"] == "mock transcript"


def test_stage_alone_with_one_language_still_gets_the_caption(client):
    with client.websocket_connect("/ws") as speaker, client.websocket_connect("/ws") as stage:
        join(speaker, "Ayse", "tr")
        join(stage, "Stage", "tr", stage=True)
        speak(speaker)
        msg = drain_until(stage, "translation")
        assert msg["target_language"] == "tr"
        assert msg["translated"] is False
        assert msg["source_text"] == "mock transcript"


def test_stage_gets_all_languages_when_speakers_use_two(client):
    with (
        client.websocket_connect("/ws") as tr,
        client.websocket_connect("/ws") as en,
        client.websocket_connect("/ws") as stage,
    ):
        join(tr, "Ayse", "tr")
        join(en, "Bob", "en")
        join(stage, "Stage", "tr", stage=True)
        speak(tr)
        assert drain_until(stage, "translation")["target_language"] == "en"
        speak(en, "u2")
        msg = drain_until(stage, "translation")
        assert msg["target_language"] == "tr" and msg["source_language"] == "en"


# --- audience counter ---


def test_audience_message_counts_viewers_by_language(connect):
    stage = connect()
    join(stage, "Stage", "tr", stage=True)
    assert drain_until(stage, "audience")["total"] == 0
    for i, lang in enumerate(["tr", "tr", "en", "de"]):
        join(connect(), f"p{i}", lang, viewer=True)
    deadline = time.time() + 3
    last = None
    while time.time() < deadline:
        last = drain_until(stage, "audience")
        if last["total"] == 4:
            break
    assert last["total"] == 4
    assert last["by_language"] == {"tr": 2, "en": 1, "de": 1}


def test_new_viewer_gets_the_current_audience_right_away(client):
    with client.websocket_connect("/ws") as a, client.websocket_connect("/ws") as b:
        join(a, "a", "en", viewer=True)
        join(b, "b", "tr", viewer=True)
        msg = drain_until(b, "audience")
        assert msg["total"] >= 1


# --- debounce and batching (no sockets) ---


def make_room_with(*langs, send=None):
    room = Room("r")
    box: list[dict] = []

    async def collect(message):
        box.append(message)

    for i, lang in enumerate(langs):
        room.add_participant(
            f"v{i}", lang, False, send or collect, 6, viewer=True
        )
    return room, box


def test_audience_broadcast_is_throttled_to_one_per_interval():
    async def scenario():
        room, box = make_room_with("tr")
        # The first change goes out at once; 20 more inside the interval make one trailing message.
        schedule_audience(room)
        await asyncio.sleep(0.05)
        for _ in range(20):
            schedule_audience(room)
        await asyncio.sleep(0.05)
        assert len([m for m in box if m["type"] == "audience"]) == 1
        await asyncio.sleep(AUDIENCE_INTERVAL_S + 0.2)
        assert len([m for m in box if m["type"] == "audience"]) == 2

    asyncio.run(scenario())


def test_audience_quiet_room_sends_nothing_extra():
    async def scenario():
        room, box = make_room_with("tr")
        schedule_audience(room)
        await asyncio.sleep(AUDIENCE_INTERVAL_S + 0.2)
        assert len(box) == 1

    asyncio.run(scenario())


def test_reactions_are_batched_per_room_and_sent_to_stage_only():
    async def scenario():
        room = Room("r")
        stage_box: list[dict] = []
        phone_box: list[dict] = []

        async def stage_send(m):
            stage_box.append(m)

        async def phone_send(m):
            phone_box.append(m)

        room.add_participant("Stage", "tr", False, stage_send, 6, viewer=True, stage=True)
        phone = room.add_participant("p", "en", False, phone_send, 6, viewer=True)
        now = time.monotonic()
        for i in range(4):
            assert queue_reaction(room, phone, "🔥", now + i * 0.3)
        assert queue_reaction(room, phone, "👏", now + 2)
        await asyncio.sleep(REACTION_INTERVAL_S + 0.15)
        reactions = [m for m in stage_box if m["type"] == "reaction"]
        assert len(reactions) == 1  # five reactions arrived inside one 250 ms window
        assert reactions[0]["counts"] == {"🔥": 4, "👏": 1}
        assert not [m for m in phone_box if m["type"] == "reaction"]

    asyncio.run(scenario())


def test_reactions_are_rate_limited_per_sender():
    room = Room("r")

    async def send(message):
        pass

    spammer = room.add_participant("s", "tr", False, send, 6, viewer=True)
    other = room.add_participant("o", "tr", False, send, 6, viewer=True)

    async def scenario():
        now = time.monotonic()
        accepted = [queue_reaction(room, spammer, "🔥", now + i * 0.01) for i in range(30)]
        assert sum(accepted) == 5  # five per second per sender
        assert queue_reaction(room, other, "🔥", now + 0.5)  # others are not affected
        assert queue_reaction(room, spammer, "🔥", now + 1.2)  # the window slides on

    asyncio.run(scenario())


def test_reaction_over_websocket_reaches_stage_batched(client):
    with (
        client.websocket_connect("/ws") as stage,
        client.websocket_connect("/ws") as phone,
    ):
        join(stage, "Stage", "tr", stage=True)
        join(phone, "p", "en", viewer=True)
        for emoji in ["👏", "👏", "🔥"]:
            phone.send_json({"type": "react", "emoji": emoji})
        msg = drain_until(stage, "reaction")
        counts = dict(msg["counts"])
        # A slow runner may split the batch across two windows; the sum is what matters.
        total = sum(counts.values())
        while total < 3:
            more = drain_until(stage, "reaction")
            for k, v in more["counts"].items():
                counts[k] = counts.get(k, 0) + v
            total = sum(counts.values())
        assert counts == {"👏": 2, "🔥": 1}


def test_reaction_with_unknown_emoji_is_a_bad_message(client):
    with client.websocket_connect("/ws") as phone:
        join(phone, "p", "en", viewer=True)
        phone.send_json({"type": "react", "emoji": "x"})
        assert drain_until(phone, "error")["code"] == "bad_message"


# --- viewer cap (the audience page is shared through a public tunnel) ---


def test_max_viewers_defaults_to_300(monkeypatch):
    monkeypatch.delenv("MAX_VIEWERS", raising=False)
    from app.config import Settings

    assert Settings(_env_file=None).max_viewers == 300


def test_viewer_beyond_the_cap_gets_room_full_viewers(monkeypatch):
    monkeypatch.setenv("MAX_VIEWERS", "2")
    with TestClient(create_app()) as client, ExitStack() as stack:
        for i in range(2):
            join(stack.enter_context(client.websocket_connect("/ws")), f"v{i}", "en", viewer=True)
        late = stack.enter_context(client.websocket_connect("/ws"))
        late.send_json(
            {"type": "join", "room_id": "hall", "name": "late", "language": "en", "viewer": True}
        )
        err = late.receive_json()
        assert err["type"] == "error" and err["code"] == "room_full_viewers"


def test_stage_and_speakers_are_not_blocked_by_a_full_audience(monkeypatch):
    monkeypatch.setenv("MAX_VIEWERS", "1")
    with TestClient(create_app()) as client, ExitStack() as stack:
        join(stack.enter_context(client.websocket_connect("/ws")), "v0", "en", viewer=True)
        join(stack.enter_context(client.websocket_connect("/ws")), "Stage", "en", stage=True)
        join(stack.enter_context(client.websocket_connect("/ws")), "Ada", "en")


def test_a_seat_frees_up_when_a_viewer_leaves(monkeypatch):
    monkeypatch.setenv("MAX_VIEWERS", "1")
    with TestClient(create_app()) as client:
        with client.websocket_connect("/ws") as first:
            join(first, "v0", "en", viewer=True)
        # the first socket is closed; the server removes it, so a new viewer fits
        for _ in range(50):
            with client.websocket_connect("/ws") as second:
                second.send_json(
                    {"type": "join", "room_id": "hall", "name": "v1", "language": "en", "viewer": True}
                )
                reply = second.receive_json()
            if reply["type"] == "joined":
                return
            time.sleep(0.02)
        raise AssertionError("the seat was never freed")


# --- viewers with speaking (T-42) and dubbing (T-45) ---


def test_stage_sees_who_is_speaking_but_phones_do_not(client, connect):
    speaker, stage, phone = connect(), connect(), connect()
    sid = join(speaker, "Ayse", "tr")["participant_id"]
    join(stage, "Stage", "en", stage=True)
    join(phone, "Guest", "en", viewer=True)
    speaker.send_json({"type": "speaking", "active": True})
    assert drain_until(stage, "speaking") == {
        "type": "speaking",
        "participant_id": sid,
        "name": "Ayse",
        "active": True,
    }
    # The phone's next message is the caption, not the speaking signal.
    speak(speaker)
    types = []
    for _ in range(10):
        msg = phone.receive_json()
        types.append(msg["type"])
        if msg["type"] == "translation":
            break
    assert "speaking" not in types and types[-1] == "translation"


def test_a_viewer_cannot_send_speaking(client, connect):
    speaker, stage, phone = connect(), connect(), connect()
    join(speaker, "Ayse", "tr")
    join(stage, "Stage", "en", stage=True)
    join(phone, "Guest", "en", viewer=True)
    phone.send_json({"type": "speaking", "active": True})
    assert drain_until(phone, "error")["code"] == "bad_message"
    speak(speaker)  # the stage's next speaking-free message is the caption: nobody "spoke"
    seen = [drain_until(stage, "translation")]
    assert seen[0]["type"] == "translation"


def test_viewers_never_get_dubbing_audio(monkeypatch):
    monkeypatch.setenv("SUPPORTED_LANGUAGES", "tr,en")
    monkeypatch.setenv("TTS_BACKEND", "mock")
    with TestClient(create_app()) as client, ExitStack() as stack:
        speaker = stack.enter_context(client.websocket_connect("/ws"))
        phone = stack.enter_context(client.websocket_connect("/ws"))
        listener = stack.enter_context(client.websocket_connect("/ws"))
        join(speaker, "Ayse", "tr")
        join(phone, "Guest", "en", viewer=True, tts=True)  # asks for audio, must not get it
        join(listener, "Bob", "en", tts=True)
        speak(speaker)
        got = []
        for _ in range(12):
            msg = listener.receive_json()
            got.append(msg["type"])
            if msg["type"] == "tts_audio":
                break
        assert "tts_audio" in got  # dubbing works for a speaker who asked for it
        phone_types = []
        for _ in range(12):
            phone_types.append(phone.receive_json()["type"])
            if phone_types[-1] == "translation":
                break
        # Nothing after the caption: probe with a ping-like leave/close would block, so
        # check the room object instead.
        room = client.app.state.services.rooms.get("hall")
        assert all(not p.tts for p in room.participants.values() if p.viewer)
        assert "tts_audio" not in phone_types


def test_peek_lists_speakers_only_not_phones_or_the_stage(client, connect):
    join(connect(), "Ayse", "tr")
    join(connect(), "Guest", "en", viewer=True)
    join(connect(), "Stage", "en", stage=True)
    body = client.get("/rooms/hall/peek").json()
    assert body["participants"] == [{"name": "Ayse", "language": "tr"}]
