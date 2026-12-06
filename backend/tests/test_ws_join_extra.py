import asyncio
import json

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.main import create_app, websocket_loop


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


# Extra cases beyond the T-09 plan list (abuse of the join handshake, CORS).


def test_five_bad_attempts_close_with_1008(client):
    with client.websocket_connect("/ws") as ws:
        for _ in range(5):
            ws.send_text("garbage")
            assert ws.receive_json()["code"] == "bad_message"
        with pytest.raises(WebSocketDisconnect) as exc:
            ws.receive_json()
        assert exc.value.code == 1008


def test_second_join_on_same_socket_gives_bad_message(client):
    with client.websocket_connect("/ws") as ws:
        ws.send_json(join_msg())
        ws.receive_json()
        ws.receive_json()
        ws.send_json(join_msg(name="Other"))
        assert ws.receive_json()["code"] == "bad_message"


def test_failed_join_does_not_leave_empty_room(app, client):
    with client.websocket_connect("/ws") as ws:
        ws.send_json(join_msg(room="ghost", language="xx"))
        ws.receive_json()
        ws.send_json(join_msg(room="ghost", name=""))
        ws.receive_json()
    assert app.state.services.rooms.get("ghost") is None


def test_cors_header_for_allowed_origin(client):
    r = client.get("/health", headers={"Origin": "http://localhost:3000"})
    assert r.headers["access-control-allow-origin"] == "http://localhost:3000"


class _DeadSocket:
    """Fake socket: the client sends one join, then its connection is gone (every send fails)."""

    def __init__(self, name="Ayse"):
        self._frames = [json.dumps(join_msg(name=name))]

    async def accept(self):
        pass

    async def receive(self):
        if self._frames:
            return {"type": "websocket.receive", "text": self._frames.pop(0)}
        return {"type": "websocket.disconnect", "code": 1006}

    async def send_json(self, message):
        raise RuntimeError("connection closed")

    async def close(self, code=1000):
        pass


def test_failed_send_after_join_does_not_leave_ghost_participant(app):
    services = app.state.services
    with pytest.raises(RuntimeError):
        asyncio.run(websocket_loop(_DeadSocket(), services))
    room = services.rooms.get("demo")
    assert room is None or room.participants == {}


def test_name_is_free_again_after_failed_send(app, client):
    with pytest.raises(RuntimeError):
        asyncio.run(websocket_loop(_DeadSocket(), app.state.services))
    with client.websocket_connect("/ws") as ws:
        ws.send_json(join_msg(name="Ayse"))
        assert ws.receive_json()["type"] == "joined"


def test_binary_frame_gives_bad_message_and_connection_stays_open(client):
    with client.websocket_connect("/ws") as ws:
        ws.send_bytes(b"\x00\x01\x02")
        assert ws.receive_json()["code"] == "bad_message"
        ws.send_json(join_msg())
        assert ws.receive_json()["type"] == "joined"


def test_binary_frame_after_join_gives_bad_message(client):
    with client.websocket_connect("/ws") as ws:
        ws.send_json(join_msg())
        ws.receive_json()
        ws.receive_json()
        ws.send_bytes(b"\xff\xfe")
        assert ws.receive_json()["code"] == "bad_message"
