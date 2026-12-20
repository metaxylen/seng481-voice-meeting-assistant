"""T-49: camera state and WebRTC signaling over the room socket. The server relays, never media.

To prove that nothing was sent, a test sends a sentinel afterwards and checks that the very next
message is the sentinel: a `speaking` from another speaker, or (for the sender itself) the
error a broken frame gets back.
"""

import asyncio
import base64
from contextlib import ExitStack

import pytest
from fastapi.testclient import TestClient

import app.camera as camera_module
from app.camera import handle_camera
from app.main import create_app
from app.rooms import Room

SDP = "v=0\r\no=- 46117 2 IN IP4 127.0.0.1\r\ns=-\r\n"
CANDIDATE = {
    "candidate": "candidate:1 1 udp 2122260223 192.168.1.20 54321 typ host",
    "sdpMid": "0",
    "sdpMLineIndex": 0,
}


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("SUPPORTED_LANGUAGES", "tr,en")
    with TestClient(create_app()) as test_client:
        yield test_client


@pytest.fixture
def connect(client):
    with ExitStack() as stack:
        yield lambda: stack.enter_context(client.websocket_connect("/ws"))


def join(ws, name, language="en", room="cam", **extra):
    ws.send_json({"type": "join", "room_id": room, "name": name, "language": language, **extra})
    joined = ws.receive_json()
    assert joined["type"] == "joined", joined
    return joined["participant_id"]


def next_of(ws, wanted, limit=40):
    """The next message of type `wanted`, skipping room chatter (participants, audience)."""
    for _ in range(limit):
        msg = ws.receive_json()
        if msg["type"] == wanted:
            return msg
        assert msg["type"] in {"participants", "audience"}, msg
    raise AssertionError(f"no {wanted}")


def next_real(ws):
    """The next message that is not room chatter."""
    while True:
        msg = ws.receive_json()
        if msg["type"] not in {"participants", "audience"}:
            return msg


def sentinel_from(speaker_ws, *receivers):
    """`speaking` from one speaker must be the next real message every receiver sees."""
    speaker_ws.send_json({"type": "speaking", "active": True})
    for ws in receivers:
        assert next_real(ws)["type"] == "speaking"
    speaker_ws.send_json({"type": "speaking", "active": False})
    for ws in receivers:
        assert next_real(ws)["type"] == "speaking"


def self_sentinel(ws):
    """A broken frame: its error must be the next real message the sender gets."""
    ws.send_text("not json")
    msg = next_real(ws)
    assert msg["type"] == "error" and msg["message"] == "Message is not valid JSON", msg


def camera(on):
    return {"type": "camera", "on": on}


def offer(to, sdp=SDP):
    return {"type": "rtc_offer", "to": to, "sdp": sdp}


@pytest.fixture
def room3(connect):
    """Three speakers (a, b, c), one stage and one audience phone in room "cam"."""
    a, b, c, stage, phone = connect(), connect(), connect(), connect(), connect()
    ids = {
        "a": join(a, "Ayse", "tr"),
        "b": join(b, "Bob"),
        "c": join(c, "Cem", "tr"),
        "stage": join(stage, "Stage", stage=True),
        "phone": join(phone, "Guest", viewer=True),
    }
    return {"a": a, "b": b, "c": c, "stage": stage, "phone": phone}, ids


# --- camera state ---


def test_camera_on_is_relayed_to_speakers_and_the_stage_but_not_to_the_sender_or_a_phone(room3):
    ws, ids = room3
    ws["a"].send_json(camera(True))
    expected = {"type": "camera", "participant_id": ids["a"], "on": True}
    assert next_real(ws["b"]) == expected
    assert next_real(ws["c"]) == expected
    assert next_real(ws["stage"]) == expected
    self_sentinel(ws["a"])
    self_sentinel(ws["phone"])  # nothing about cameras was queued for the phone


def test_camera_on_twice_is_relayed_once(room3):
    ws, _ = room3
    ws["a"].send_json(camera(True))
    ws["a"].send_json(camera(True))
    assert next_real(ws["b"])["on"] is True
    sentinel_from(ws["c"], ws["b"])


def test_camera_off_when_already_off_is_silent(room3):
    ws, _ = room3
    ws["a"].send_json(camera(False))
    self_sentinel(ws["a"])
    sentinel_from(ws["c"], ws["b"])


def test_camera_off_is_relayed(room3):
    ws, ids = room3
    ws["a"].send_json(camera(True))
    ws["a"].send_json(camera(False))
    assert next_real(ws["b"])["on"] is True
    assert next_real(ws["b"]) == {"type": "camera", "participant_id": ids["a"], "on": False}


def five_speakers(connect):
    sockets = [connect() for _ in range(5)]
    ids = [join(ws, f"s{i}") for i, ws in enumerate(sockets)]
    return sockets, ids


def test_fifth_camera_gets_camera_limit_and_is_not_relayed(connect):
    sockets, _ = five_speakers(connect)
    for ws in sockets[:4]:
        ws.send_json(camera(True))
    watcher, fifth = sockets[0], sockets[4]
    for _ in range(4):
        assert next_real(fifth)["type"] == "camera"
    for _ in range(3):
        assert next_real(watcher)["type"] == "camera"
    fifth.send_json(camera(True))
    error = next_real(fifth)
    assert error["type"] == "error" and error["code"] == "camera_limit"
    sentinel_from(sockets[1], watcher)  # the refused camera was not relayed


def test_camera_slot_is_free_again_after_someone_turns_theirs_off(connect):
    sockets, ids = five_speakers(connect)
    for ws in sockets[:4]:
        ws.send_json(camera(True))
    fifth = sockets[4]
    for _ in range(4):
        next_real(fifth)
    sockets[0].send_json(camera(False))
    assert next_real(fifth) == {"type": "camera", "participant_id": ids[0], "on": False}
    fifth.send_json(camera(True))
    self_sentinel(fifth)  # no camera_limit this time
    msg = next_real(sockets[0])
    while msg["participant_id"] != ids[4]:
        msg = next_real(sockets[0])
    assert msg == {"type": "camera", "participant_id": ids[4], "on": True}


def test_max_cameras_setting_is_respected(monkeypatch):
    monkeypatch.setenv("MAX_CAMERAS", "2")
    with TestClient(create_app()) as client, ExitStack() as stack:
        sockets = [stack.enter_context(client.websocket_connect("/ws")) for _ in range(3)]
        for i, ws in enumerate(sockets):
            join(ws, f"s{i}")
        sockets[0].send_json(camera(True))
        sockets[1].send_json(camera(True))
        for _ in range(2):
            assert next_real(sockets[2])["type"] == "camera"
        sockets[2].send_json(camera(True))
        assert next_real(sockets[2])["code"] == "camera_limit"


def test_camera_before_join_is_not_joined_error(client):
    with client.websocket_connect("/ws") as ws:
        ws.send_json(camera(True))
        assert ws.receive_json()["code"] == "not_joined"
        ws.send_json(offer("p_1"))
        assert ws.receive_json()["code"] == "not_joined"


# --- signaling relay ---


def test_offer_is_relayed_only_to_the_target_with_from(room3):
    ws, ids = room3
    ws["a"].send_json(offer(ids["b"]))
    assert next_real(ws["b"]) == {"type": "rtc_offer", "from": ids["a"], "sdp": SDP}
    sentinel_from(ws["b"], ws["c"], ws["stage"])  # Cem and the stage got nothing before it


def test_voice_signaling_keeps_its_channel_and_video_relays_stay_unchanged(room3):
    ws, ids = room3
    ws["a"].send_json({**offer(ids["b"]), "channel": "voice"})
    assert next_real(ws["b"]) == {
        "type": "rtc_offer",
        "from": ids["a"],
        "sdp": SDP,
        "channel": "voice",
    }
    ws["a"].send_json({"type": "rtc_ice", "to": ids["b"], "candidate": CANDIDATE, "channel": "voice"})
    relayed = next_real(ws["b"])
    assert relayed["channel"] == "voice" and relayed["from"] == ids["a"]
    ws["a"].send_json({**offer(ids["b"]), "channel": "video"})
    assert next_real(ws["b"]) == {"type": "rtc_offer", "from": ids["a"], "sdp": SDP}
    sentinel_from(ws["b"], ws["c"], ws["stage"])


def test_answer_is_relayed_only_to_the_target(room3):
    ws, ids = room3
    ws["b"].send_json({"type": "rtc_answer", "to": ids["a"], "sdp": "answer"})
    assert next_real(ws["a"]) == {"type": "rtc_answer", "from": ids["b"], "sdp": "answer"}
    sentinel_from(ws["a"], ws["c"], ws["stage"])


def test_ice_is_relayed_only_to_the_target(room3):
    ws, ids = room3
    ws["a"].send_json({"type": "rtc_ice", "to": ids["c"], "candidate": CANDIDATE})
    assert next_real(ws["c"]) == {"type": "rtc_ice", "from": ids["a"], "candidate": CANDIDATE}
    sentinel_from(ws["c"], ws["b"], ws["stage"])


def test_sdp_and_candidate_arrive_unchanged(room3):
    ws, ids = room3
    sdp = "v=0\r\na=group:BUNDLE 0\r\na=ice-ufrag:é+/=\r\n" + "a=x\r\n" * 500
    ws["a"].send_json(offer(ids["b"], sdp=sdp))
    assert next_real(ws["b"])["sdp"] == sdp
    odd = {
        "candidate": "candidate:9 1 tcp 1 ::1 9 typ host tcptype active",
        "usernameFragment": "üñ",
    }
    ws["a"].send_json({"type": "rtc_ice", "to": ids["b"], "candidate": odd})
    assert next_real(ws["b"])["candidate"] == odd


def test_rtc_to_unknown_id_is_dropped_silently(room3):
    ws, _ = room3
    ws["a"].send_json(offer("p_999"))
    self_sentinel(ws["a"])
    sentinel_from(ws["a"], ws["b"], ws["c"])


def test_rtc_to_self_is_dropped_silently(room3):
    ws, ids = room3
    ws["a"].send_json(offer(ids["a"]))
    self_sentinel(ws["a"])


def test_rtc_to_an_audience_phone_is_dropped_and_the_phone_gets_nothing(room3):
    ws, ids = room3
    ws["a"].send_json(offer(ids["phone"]))
    self_sentinel(ws["a"])
    self_sentinel(ws["phone"])


@pytest.mark.parametrize(
    "message",
    [
        camera(True),
        {"type": "rtc_offer", "to": "p_1", "sdp": SDP},
        {"type": "rtc_answer", "to": "p_1", "sdp": SDP},
        {"type": "rtc_ice", "to": "p_1", "candidate": CANDIDATE},
    ],
    ids=["camera", "rtc_offer", "rtc_answer", "rtc_ice"],
)
def test_audience_phone_cannot_send_camera_or_rtc(room3, message):
    ws, _ = room3
    ws["phone"].send_json(message)
    assert next_real(ws["phone"])["code"] == "bad_message"
    sentinel_from(ws["b"], ws["a"], ws["stage"])


def test_stage_cannot_send_camera(room3):
    ws, _ = room3
    ws["stage"].send_json(camera(True))
    assert next_real(ws["stage"])["code"] == "bad_message"
    sentinel_from(ws["c"], ws["a"], ws["b"])


def test_stage_can_send_offer_to_a_speaker_and_the_speaker_can_answer_it(room3):
    ws, ids = room3
    ws["stage"].send_json(offer(ids["a"]))
    assert next_real(ws["a"]) == {"type": "rtc_offer", "from": ids["stage"], "sdp": SDP}
    ws["a"].send_json({"type": "rtc_answer", "to": ids["stage"], "sdp": "answer"})
    assert next_real(ws["stage"]) == {"type": "rtc_answer", "from": ids["a"], "sdp": "answer"}


def test_oversized_sdp_is_bad_message_and_not_relayed(room3):
    ws, ids = room3
    ws["a"].send_json(offer(ids["b"], sdp="x" * 16_385))
    assert next_real(ws["a"])["code"] == "bad_message"
    sentinel_from(ws["c"], ws["b"])


def test_rtc_rate_limit_drops_the_extra_messages(room3, monkeypatch):
    monkeypatch.setattr(camera_module, "RTC_PER_SECOND", 3)
    ws, ids = room3
    for i in range(5):
        ws["a"].send_json(offer(ids["b"], sdp=f"s{i}"))
    self_sentinel(ws["a"])  # no error for the two dropped ones
    assert [next_real(ws["b"])["sdp"] for _ in range(3)] == ["s0", "s1", "s2"]
    sentinel_from(ws["c"], ws["b"])


# --- late joiners and leaving ---


def test_late_speaker_gets_camera_snapshot_in_turn_on_order_after_participants(connect):
    a, b = connect(), connect()
    a_id, b_id = join(a, "Ayse", "tr"), join(b, "Bob")
    b.send_json(camera(True))  # Bob first, then Ayse
    assert next_real(a)["participant_id"] == b_id
    a.send_json(camera(True))
    assert next_real(b)["participant_id"] == a_id
    late = connect()
    join(late, "Cem", "tr")
    assert late.receive_json()["type"] == "participants"
    assert late.receive_json() == {"type": "camera", "participant_id": b_id, "on": True}
    assert late.receive_json() == {"type": "camera", "participant_id": a_id, "on": True}


def test_late_stage_gets_the_snapshot(connect):
    a = connect()
    a_id = join(a, "Ayse", "tr")
    a.send_json(camera(True))
    self_sentinel(a)
    stage = connect()
    join(stage, "Stage", stage=True)
    assert stage.receive_json()["type"] == "audience"
    assert stage.receive_json() == {"type": "camera", "participant_id": a_id, "on": True}


def test_audience_phone_gets_no_snapshot(connect):
    a = connect()
    join(a, "Ayse", "tr")
    a.send_json(camera(True))
    self_sentinel(a)
    phone = connect()
    join(phone, "Guest", viewer=True)
    assert phone.receive_json()["type"] == "audience"
    self_sentinel(phone)


def test_leave_clears_the_camera_and_sends_rtc_close(room3):
    ws, ids = room3
    ws["a"].send_json(camera(True))
    for name in ("b", "c", "stage"):
        assert next_real(ws[name])["on"] is True
    ws["a"].send_json({"type": "leave"})
    for name in ("b", "c", "stage"):
        assert next_real(ws[name]) == {"type": "camera", "participant_id": ids["a"], "on": False}
        assert next_real(ws[name]) == {"type": "rtc_close", "participant_id": ids["a"]}
    self_sentinel(ws["phone"])


def test_abrupt_disconnect_clears_the_camera_and_sends_rtc_close(client):
    with client.websocket_connect("/ws") as b:
        join(b, "Bob")
        with client.websocket_connect("/ws") as a:
            a_id = join(a, "Ayse", "tr")
            a.send_json(camera(True))
            assert next_real(b)["on"] is True
        # The `with` closed Ayse's socket without a leave message.
        assert next_real(b) == {"type": "camera", "participant_id": a_id, "on": False}
        assert next_real(b) == {"type": "rtc_close", "participant_id": a_id}


def test_leaving_frees_the_camera_slot(monkeypatch):
    monkeypatch.setenv("MAX_CAMERAS", "1")
    with TestClient(create_app()) as client, client.websocket_connect("/ws") as b:
        join(b, "Bob")
        with client.websocket_connect("/ws") as a:
            join(a, "Ayse", "tr")
            a.send_json(camera(True))
            next_real(b)
            b.send_json(camera(True))
            assert next_real(b)["code"] == "camera_limit"
        assert next_real(b)["type"] == "camera"  # Ayse's camera off
        assert next_real(b)["type"] == "rtc_close"
        b.send_json(camera(True))
        self_sentinel(b)  # the slot is free: no camera_limit


def test_stage_leaving_sends_rtc_close_to_the_speakers(room3):
    ws, ids = room3
    ws["stage"].send_json({"type": "leave"})
    for name in ("a", "b", "c"):
        assert next_real(ws[name]) == {"type": "rtc_close", "participant_id": ids["stage"]}
    self_sentinel(ws["phone"])


def test_after_end_meeting_camera_and_rtc_are_not_relayed_and_give_no_error(room3):
    ws, ids = room3
    ws["a"].send_json({"type": "end_meeting"})
    for name in ("a", "b"):
        next_of(ws[name], "meeting_ended")
        next_of(ws[name], "summary")
    ws["a"].send_json(camera(True))
    ws["a"].send_json(offer(ids["b"]))
    self_sentinel(ws["a"])  # no error for either
    self_sentinel(ws["b"])  # and nothing reached Bob


def test_rejoin_after_a_drop_gets_a_new_id_and_the_old_camera_is_gone(client):
    with client.websocket_connect("/ws") as b:
        join(b, "Bob")
        with client.websocket_connect("/ws") as a:
            old_id = join(a, "Ayse", "tr")
            a.send_json(camera(True))
            next_real(b)
        assert next_real(b) == {"type": "camera", "participant_id": old_id, "on": False}
        assert next_real(b)["type"] == "rtc_close"
        with client.websocket_connect("/ws") as again:
            new_id = join(again, "Ayse", "tr")
            assert new_id != old_id
            assert again.receive_json()["type"] == "participants"
            self_sentinel(again)  # no camera snapshot: the old camera is gone


def test_one_broken_recipient_does_not_stop_the_relay_to_others():
    async def scenario():
        room = Room("r")
        got: list[dict] = []

        async def ok(message: dict) -> None:
            got.append(message)

        async def broken(message: dict) -> None:
            raise ConnectionError("socket gone")

        sender = room.add_participant("Ayse", "tr", False, ok, 6)
        room.add_participant("Broken", "en", False, broken, 6)
        room.add_participant("Bob", "en", False, ok, 6)
        assert await handle_camera(room, sender, True, 4) is None
        return got

    got = asyncio.run(scenario())
    assert got == [{"type": "camera", "participant_id": "p_1", "on": True}]


def test_utterances_still_work_while_cameras_are_on(connect):
    a, b = connect(), connect()
    join(a, "Ayse", "tr")
    join(b, "Bob")
    a.send_json(camera(True))
    b.send_json(camera(True))
    a.send_json(
        {
            "type": "utterance",
            "utterance_id": "u1",
            "mime_type": "audio/webm",
            "audio_b64": base64.b64encode(b"hello").decode(),
            "duration_ms": 1000,
        }
    )
    assert next_of_any(a, "transcript")["text"]
    msg = next_of_any(b, "translation")
    assert msg["target_language"] == "en" and msg["speaker_name"] == "Ayse"


def next_of_any(ws, wanted, limit=40):
    for _ in range(limit):
        msg = ws.receive_json()
        if msg["type"] == wanted:
            return msg
    raise AssertionError(f"no {wanted}")
