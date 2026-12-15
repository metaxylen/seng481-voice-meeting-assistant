"""T-42: the "who is talking" signal is relayed to everyone else in the room."""

import base64

import pytest
from fastapi.testclient import TestClient

import app.main as main_module
from app.main import _SpeakingRelay, create_app


def _join(ws, name, language, room="talk"):
    ws.send_json({"type": "join", "room_id": room, "name": name, "language": language})
    joined = ws.receive_json()
    ws.receive_json()  # participants
    return joined["participant_id"]


def _utterance():
    return {
        "type": "utterance",
        "utterance_id": "u1",
        "mime_type": "audio/webm",
        "audio_b64": base64.b64encode(b"hello").decode(),
        "duration_ms": 1000,
    }


@pytest.fixture
def pair():
    with (
        TestClient(create_app()) as client,
        client.websocket_connect("/ws") as a,
        client.websocket_connect("/ws") as b,
    ):
        a_id = _join(a, "Ayse", "tr")
        _join(b, "Bob", "en")
        a.receive_json()  # participants (Bob joined)
        yield a, b, a_id


def test_speaking_is_relayed_to_others_but_not_to_the_speaker(pair):
    a, b, a_id = pair
    a.send_json({"type": "speaking", "active": True})
    assert b.receive_json() == {
        "type": "speaking",
        "participant_id": a_id,
        "name": "Ayse",
        "active": True,
    }
    # The speaker gets nothing back: the next thing Ayse receives is her own transcript.
    a.send_json(_utterance())
    assert a.receive_json()["type"] == "transcript"


def test_repeated_state_is_not_relayed_twice(pair):
    a, b, _ = pair
    a.send_json({"type": "speaking", "active": True})
    a.send_json({"type": "speaking", "active": True})
    a.send_json({"type": "speaking", "active": False})
    assert b.receive_json()["active"] is True
    assert b.receive_json()["active"] is False


def test_quick_restart_is_throttled(pair, monkeypatch):
    monkeypatch.setattr(main_module, "SPEAKING_MIN_INTERVAL_S", 60.0)
    a, b, _ = pair
    a.send_json({"type": "speaking", "active": True})
    a.send_json({"type": "speaking", "active": False})
    a.send_json({"type": "speaking", "active": True})  # too soon: dropped
    a.send_json(_utterance())
    assert b.receive_json()["active"] is True
    assert b.receive_json()["active"] is False
    assert b.receive_json()["type"] == "translation"


def test_leaving_while_speaking_clears_the_indicator():
    with TestClient(create_app()) as client, client.websocket_connect("/ws") as b:
        _join(b, "Bob", "en")
        with client.websocket_connect("/ws") as a:
            a_id = _join(a, "Ayse", "tr")
            b.receive_json()  # participants (Ayse joined)
            a.send_json({"type": "speaking", "active": True})
            assert b.receive_json()["active"] is True
        assert b.receive_json() == {
            "type": "speaking",
            "participant_id": a_id,
            "name": "Ayse",
            "active": False,
        }
        assert b.receive_json()["type"] == "participants"


def test_speaking_before_join_gives_not_joined():
    with TestClient(create_app()) as client, client.websocket_connect("/ws") as ws:
        ws.send_json({"type": "speaking", "active": True})
        assert ws.receive_json()["code"] == "not_joined"


def test_speaking_without_a_boolean_is_a_bad_message(pair):
    a, _, _ = pair
    a.send_json({"type": "speaking", "active": "yes"})
    assert a.receive_json()["code"] == "bad_message"


def test_relay_state_accepts_only_changes():
    relay = _SpeakingRelay()
    assert relay.accept(False, 0.0) is False  # already silent
    assert relay.accept(True, 1.0) is True
    assert relay.accept(True, 1.1) is False  # already speaking
    assert relay.accept(False, 1.2) is True
    assert relay.accept(True, 1.25) is False  # restart within the interval
    assert relay.accept(True, 2.0) is True
