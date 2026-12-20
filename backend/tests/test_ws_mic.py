"""Per-person microphone state: `mic {on}` is stored and relayed to speakers and the stage."""

import asyncio

import pytest
from fastapi.testclient import TestClient

import app.camera as camera_module
from app.camera import MicLimiter, handle_mic
from app.main import create_app
from app.protocol import ProtocolError, parse_client_message, to_json
from app.rooms import Room


def _join(ws, name, room="mics", **extra):
    ws.send_json({"type": "join", "room_id": room, "name": name, "language": "en", **extra})
    joined = ws.receive_json()
    assert joined["type"] == "joined", joined
    ws.receive_json()  # participants
    return joined["participant_id"]


@pytest.fixture
def client():
    with TestClient(create_app()) as c:
        yield c


def test_mic_is_relayed_to_the_others_but_not_back(client):
    with client.websocket_connect("/ws") as a, client.websocket_connect("/ws") as b:
        a_id = _join(a, "Ayse")
        _join(b, "Bob")
        a.receive_json()  # participants (Bob joined)
        a.send_json({"type": "mic", "on": True})
        assert b.receive_json() == {"type": "mic", "participant_id": a_id, "on": True}
        # Nothing came back to the sender: its next message is the error for a broken frame.
        a.send_json({"type": "mic", "on": "yes"})
        assert a.receive_json()["type"] == "error"


def test_same_state_twice_is_relayed_once(client):
    with client.websocket_connect("/ws") as a, client.websocket_connect("/ws") as b:
        a_id = _join(a, "Ayse")
        _join(b, "Bob")
        a.send_json({"type": "mic", "on": True})
        a.send_json({"type": "mic", "on": True})
        a.send_json({"type": "mic", "on": False})
        assert b.receive_json() == {"type": "mic", "participant_id": a_id, "on": True}
        assert b.receive_json()["on"] is False


def test_a_late_joiner_hears_the_known_mic_states(client):
    with client.websocket_connect("/ws") as a:
        a_id = _join(a, "Ayse")
        a.send_json({"type": "mic", "on": False})
        with client.websocket_connect("/ws") as b:
            b.send_json({"type": "join", "room_id": "mics", "name": "Bob", "language": "en"})
            assert b.receive_json()["type"] == "joined"
            assert b.receive_json()["type"] == "participants"
            assert b.receive_json() == {"type": "mic", "participant_id": a_id, "on": False}


def test_a_viewer_cannot_send_mic(client):
    with client.websocket_connect("/ws") as v:
        _join(v, "Phone", viewer=True)
        v.send_json({"type": "mic", "on": True})
        for _ in range(5):
            reply = v.receive_json()
            if reply["type"] == "error":
                break
        assert reply["code"] == "bad_message"


def test_a_phone_is_not_told_about_mics():
    async def scenario():
        room = Room("r")
        got: list[dict] = []

        async def collect(message: dict) -> None:
            got.append(message)

        sender = room.add_participant("Ayse", "en", False, collect, 6)
        room.add_participant("Phone", "en", False, collect, 6, viewer=True)
        await handle_mic(room, sender, True, MicLimiter())
        return got

    assert asyncio.run(scenario()) == []


def test_parse_mic_rejects_non_booleans():
    assert parse_client_message('{"type": "mic", "on": true}').on is True
    for bad in ('{"type": "mic"}', '{"type": "mic", "on": 1}', '{"type": "mic", "on": "true"}'):
        with pytest.raises(ProtocolError):
            parse_client_message(bad)


def test_mic_status_serialises():
    from app.protocol import MicStatusMessage

    assert to_json(MicStatusMessage(participant_id="p_1", on=True)) == {
        "type": "mic",
        "participant_id": "p_1",
        "on": True,
    }


def test_limiter_stops_a_flood_but_the_window_reopens():
    now = [0.0]
    limiter = MicLimiter(clock=lambda: now[0])
    assert [limiter.allow() for _ in range(camera_module.MIC_MAX_CHANGES + 2)].count(True) == (
        camera_module.MIC_MAX_CHANGES
    )
    now[0] += camera_module.MIC_WINDOW_S + 0.1
    assert limiter.allow()


def test_a_rate_limited_change_is_relayed_after_the_window(monkeypatch):
    monkeypatch.setattr(camera_module, "MIC_WINDOW_S", 0.05)

    async def scenario():
        room = Room("r")
        got: list[dict] = []

        async def collect(message: dict) -> None:
            got.append(message)

        async def silent(message: dict) -> None:
            pass

        sender = room.add_participant("Ayse", "en", False, silent, 6)
        room.add_participant("Bob", "en", False, collect, 6)
        limiter = MicLimiter()
        for i in range(camera_module.MIC_MAX_CHANGES):
            await handle_mic(room, sender, i % 2 == 0, limiter)
        relayed = len(got)
        final = not sender.mic_sent  # a change the limiter drops
        await handle_mic(room, sender, final, limiter)
        assert len(got) == relayed  # dropped for now
        await asyncio.sleep(0.15)
        return got[relayed:], final

    later, final = asyncio.run(scenario())
    assert later == [{"type": "mic", "participant_id": "p_1", "on": final}]
