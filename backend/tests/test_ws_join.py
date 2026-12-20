import pytest
from fastapi.testclient import TestClient

from app.main import create_app


def join_msg(room="demo", name="Ayse", language="tr"):
    return {"type": "join", "room_id": room, "name": name, "language": language}


@pytest.fixture
def app():
    return create_app()


@pytest.fixture
def client(app):
    # One shared event loop for every socket, as under uvicorn. Without the context manager
    # each websocket_connect gets its own loop, and cross-socket sends can hang.
    with TestClient(app) as test_client:
        yield test_client


def test_join_receives_joined_and_participants(client):
    with client.websocket_connect("/ws") as ws:
        ws.send_json(join_msg())
        joined = ws.receive_json()
        assert joined["type"] == "joined"
        assert joined["participant_id"] == "p_1"
        assert joined["room_id"] == "demo"
        participants = ws.receive_json()
        assert participants["type"] == "participants"
        assert len(participants["participants"]) == 1


def test_second_client_sees_both(client):
    with client.websocket_connect("/ws") as a, client.websocket_connect("/ws") as b:
        a.send_json(join_msg(name="Ayse"))
        a.receive_json()
        a.receive_json()
        b.send_json(join_msg(name="Bob", language="en"))
        assert b.receive_json()["type"] == "joined"
        for ws in (b, a):
            msg = ws.receive_json()
            assert msg["type"] == "participants"
            assert sorted(p["name"] for p in msg["participants"]) == ["Ayse", "Bob"]


def _two_joined(client, a, b):
    a.send_json(join_msg(name="Ayse"))
    a.receive_json()
    a.receive_json()
    b.send_json(join_msg(name="Bob", language="en"))
    b.receive_json()
    b.receive_json()
    a.receive_json()


def test_leave_broadcasts_updated_participants(client):
    with client.websocket_connect("/ws") as a, client.websocket_connect("/ws") as b:
        _two_joined(client, a, b)
        b.send_json({"type": "leave"})
        msg = a.receive_json()
        assert msg["type"] == "participants"
        assert [p["name"] for p in msg["participants"]] == ["Ayse"]


def test_disconnect_removes_participant(client):
    with client.websocket_connect("/ws") as a:
        with client.websocket_connect("/ws") as b:
            _two_joined(client, a, b)
        msg = a.receive_json()
        assert msg["type"] == "participants"
        assert [p["name"] for p in msg["participants"]] == ["Ayse"]


def test_duplicate_name_gets_name_taken_error(client):
    with client.websocket_connect("/ws") as a, client.websocket_connect("/ws") as b:
        a.send_json(join_msg(name="Ayse"))
        a.receive_json()
        a.receive_json()
        b.send_json(join_msg(name="ayse"))
        msg = b.receive_json()
        assert msg["type"] == "error"
        assert msg["code"] == "name_taken"


def test_unsupported_language_error(client):
    with client.websocket_connect("/ws") as ws:
        ws.send_json(join_msg(language="xx"))
        msg = ws.receive_json()
        assert msg["type"] == "error"
        assert msg["code"] == "unsupported_language"


def test_message_before_join_gives_not_joined(client):
    with client.websocket_connect("/ws") as ws:
        ws.send_json({"type": "end_meeting"})
        msg = ws.receive_json()
        assert msg["type"] == "error"
        assert msg["code"] == "not_joined"


def test_garbage_gives_bad_message_and_connection_stays_open(client):
    with client.websocket_connect("/ws") as ws:
        ws.send_text("not json")
        msg = ws.receive_json()
        assert msg["code"] == "bad_message"
        ws.send_json(join_msg())
        assert ws.receive_json()["type"] == "joined"


def test_invalid_room_id_error(client):
    with client.websocket_connect("/ws") as ws:
        ws.send_json(join_msg(room="bad room"))
        assert ws.receive_json()["code"] == "invalid_room_id"


def test_join_ended_room_gets_meeting_ended_error(app, client):
    with client.websocket_connect("/ws") as a, client.websocket_connect("/ws") as b:
        a.send_json(join_msg(name="Ayse"))
        a.receive_json()
        a.receive_json()
        app.state.services.rooms.get("demo").ended = True
        b.send_json(join_msg(name="Bob"))
        msg = b.receive_json()
        assert msg["type"] == "error"
        assert msg["code"] == "meeting_ended"


def test_join_removes_expired_idle_rooms(app, client):
    rooms = app.state.services.rooms
    rooms.get_or_create("old").last_activity = 0
    with client.websocket_connect("/ws") as ws:
        ws.send_json(join_msg())
        ws.receive_json()
        assert rooms.get("old") is None


def test_joined_carries_room_start_time(app, client):
    # Everyone in the room sees the same meeting clock (T-48): it counts from the room's creation.
    with client.websocket_connect("/ws") as a, client.websocket_connect("/ws") as b:
        a.send_json(join_msg(name="Ayse"))
        first = a.receive_json()
        a.receive_json()  # participants
        b.send_json(join_msg(name="Bob"))
        second = b.receive_json()
        room = app.state.services.rooms.get("demo")
        assert first["started_at"] == second["started_at"] == room.created_at


def test_join_ended_empty_room_starts_a_fresh_meeting(app, client):
    app.state.services.rooms.get_or_create("again").ended = True
    with client.websocket_connect("/ws") as ws:
        ws.send_json(join_msg(room="again"))
        assert ws.receive_json()["type"] == "joined"


def test_demo_room_cannot_be_ended(app, client):
    with client.websocket_connect("/ws") as ws:
        ws.send_json(join_msg(room="canli-demo"))
        ws.receive_json()
        ws.receive_json()
        ws.send_json({"type": "end_meeting"})
        ws.send_json({"type": "ping"})
    room = app.state.services.rooms.get("canli-demo")
    assert room is None or not room.ended
