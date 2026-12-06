import base64

from fastapi.testclient import TestClient

from app.main import create_app


def join_msg(name, language):
    return {"type": "join", "room_id": "demo", "name": name, "language": language}


def test_end_to_end_two_clients():
    # The context manager keeps both sockets on one event loop, as under uvicorn.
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
        transcript = a.receive_json()
        assert transcript["type"] == "transcript"
        assert transcript["text"] == "mock transcript"
        translation = b.receive_json()
        assert translation["type"] == "translation"
        assert translation["text"] == "[en] mock transcript"
