import base64

from fastapi.testclient import TestClient

from app.main import create_app


def _join(ws, name, language):
    ws.send_json({"type": "join", "room_id": "demo", "name": name, "language": language})
    ws.receive_json()  # joined
    ws.receive_json()  # participants


def _utterance(utterance_id="u1"):
    return {
        "type": "utterance",
        "utterance_id": utterance_id,
        "mime_type": "audio/webm",
        "audio_b64": base64.b64encode(b"hello").decode(),
        "duration_ms": 1000,
    }


def test_end_meeting_sends_meeting_ended_then_summary_to_everyone():
    with (
        TestClient(create_app()) as client,
        client.websocket_connect("/ws") as a,
        client.websocket_connect("/ws") as b,
    ):
        _join(a, "Ayse", "tr")
        _join(b, "Bob", "en")
        a.receive_json()  # participants (Bob joined)

        a.send_json(_utterance())
        assert a.receive_json()["type"] == "transcript"
        assert b.receive_json()["type"] == "translation"

        a.send_json({"type": "end_meeting"})
        for ws, language in ((a, "tr"), (b, "en")):
            assert ws.receive_json() == {"type": "meeting_ended"}
            summary = ws.receive_json()
            assert summary["type"] == "summary"
            assert summary["language"] == language
            assert summary["backend"] == "extractive"
            assert isinstance(summary["text"], str) and summary["text"]
            assert isinstance(summary["action_items"], list)


def test_utterance_after_end_gets_meeting_ended_error():
    with TestClient(create_app()) as client, client.websocket_connect("/ws") as a:
        _join(a, "Ayse", "tr")
        a.send_json({"type": "end_meeting"})
        assert a.receive_json() == {"type": "meeting_ended"}
        assert a.receive_json()["type"] == "summary"

        a.send_json(_utterance("u2"))
        error = a.receive_json()
        assert error["type"] == "error"
        assert error["code"] == "meeting_ended"
        assert error["utterance_id"] == "u2"
