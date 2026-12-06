import base64
import time

from fastapi.testclient import TestClient

from app.main import create_app


def join_msg(name, language):
    return {"type": "join", "room_id": "demo", "name": name, "language": language}


def test_transcript_endpoint_returns_attachment():
    # The context manager keeps both sockets and the later HTTP call on one event loop.
    with (
        TestClient(create_app()) as client,
        client.websocket_connect("/ws") as a,
        client.websocket_connect("/ws") as b,
    ):
        a.send_json(join_msg("Ayse", "tr"))
        a.receive_json()  # joined
        a.receive_json()  # participants
        b.send_json(join_msg("Bob", "en"))
        b.receive_json()  # joined
        b.receive_json()  # participants
        a.receive_json()  # participants (Bob joined)

        a.send_json(
            {
                "type": "utterance",
                "utterance_id": "u1",
                "mime_type": "audio/webm",
                "audio_b64": base64.b64encode(b"hello").decode(),
                "duration_ms": 1000,
            }
        )
        assert a.receive_json()["type"] == "transcript"
        assert b.receive_json()["type"] == "translation"

        # The entry is stored right after the messages go out; wait for it briefly.
        response = client.get("/rooms/demo/transcript", params={"lang": "en"})
        deadline = time.time() + 5
        while not response.text and time.time() < deadline:
            time.sleep(0.05)
            response = client.get("/rooms/demo/transcript", params={"lang": "en"})

    assert response.status_code == 200
    assert response.headers["content-type"] == "text/plain; charset=utf-8"
    assert (
        'attachment; filename="transcript-demo-en.txt"' in response.headers["content-disposition"]
    )
    assert "[en] mock transcript" in response.text


def test_transcript_unknown_room_is_404():
    with TestClient(create_app()) as client:
        response = client.get("/rooms/nope/transcript", params={"lang": "en"})
    assert response.status_code == 404
    assert response.json() == {"detail": "room not found"}


def test_transcript_unsupported_lang_is_400():
    with TestClient(create_app()) as client:
        response = client.get("/rooms/demo/transcript", params={"lang": "xx"})
    assert response.status_code == 400
