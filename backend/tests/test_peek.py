"""GET /rooms/{id}/peek: who is in a room, without joining it."""

from fastapi.testclient import TestClient

from app.main import create_app


def join_msg(name, language, room="demo"):
    return {"type": "join", "room_id": room, "name": name, "language": language}


def test_peek_unknown_room_is_empty_not_an_error():
    with TestClient(create_app()) as client:
        response = client.get("/rooms/nobody-here/peek")
    assert response.status_code == 200
    assert response.json() == {
        "room_id": "nobody-here",
        "exists": False,
        "ended": False,
        "participants": [],
    }


def test_peek_lists_names_and_languages_only():
    with TestClient(create_app()) as client, client.websocket_connect("/ws") as ws:
        ws.send_json(join_msg("Ayse", "tr"))
        ws.receive_json()
        ws.receive_json()
        body = client.get("/rooms/demo/peek").json()
    assert body["exists"] is True
    assert body["ended"] is False
    assert body["participants"] == [{"name": "Ayse", "language": "tr"}]


def test_peek_reports_an_ended_meeting():
    with TestClient(create_app()) as client, client.websocket_connect("/ws") as ws:
        ws.send_json(join_msg("Ayse", "tr"))
        ws.receive_json()
        ws.receive_json()
        ws.send_json({"type": "end_meeting"})
        while ws.receive_json()["type"] != "summary":
            pass
        body = client.get("/rooms/demo/peek").json()
    assert body["ended"] is True


def test_peek_does_not_create_a_room():
    app = create_app()
    with TestClient(app) as client:
        client.get("/rooms/ghost/peek")
        assert len(app.state.services.rooms) == 0


def test_peek_rejects_an_invalid_room_id():
    with TestClient(create_app()) as client:
        response = client.get("/rooms/bad%20room/peek")
    assert response.status_code == 400
