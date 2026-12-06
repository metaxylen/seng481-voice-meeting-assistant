import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.main import create_app


def join_msg(room="demo", name="Ayse", language="tr"):
    return {"type": "join", "room_id": room, "name": name, "language": language}


@pytest.fixture
def app():
    return create_app()


@pytest.fixture
def client(app):
    return TestClient(app)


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
