import base64

from fastapi.testclient import TestClient

from app.main import create_app


def join_msg(name, language):
    return {"type": "join", "room_id": "demo", "name": name, "language": language}


def join(ws, name, language):
    ws.send_json(join_msg(name, language))
    assert ws.receive_json()["type"] == "joined"
    assert ws.receive_json()["type"] == "participants"


def test_three_languages_fan_out(monkeypatch):
    monkeypatch.setenv("SUPPORTED_LANGUAGES", "tr,en,de")
    # The context manager keeps all sockets on one event loop, as under uvicorn.
    with (
        TestClient(create_app()) as client,
        client.websocket_connect("/ws") as tr,
        client.websocket_connect("/ws") as en,
        client.websocket_connect("/ws") as de,
    ):
        join(tr, "Ayse", "tr")
        join(en, "Bob", "en")
        tr.receive_json()  # participants (Bob joined)
        join(de, "Dieter", "de")
        tr.receive_json()  # participants (Dieter joined)
        en.receive_json()  # participants (Dieter joined)

        tr.send_json(
            {
                "type": "utterance",
                "utterance_id": "u1",
                "mime_type": "audio/webm",
                "audio_b64": base64.b64encode(b"hello").decode(),
                "duration_ms": 1000,
            }
        )
        assert tr.receive_json()["type"] == "transcript"
        to_en = en.receive_json()
        to_de = de.receive_json()
        assert (to_en["type"], to_en["text"]) == ("translation", "[en] mock transcript")
        assert (to_de["type"], to_de["text"]) == ("translation", "[de] mock transcript")


def test_third_language_rejected_when_not_enabled(monkeypatch):
    # Set explicitly so a local backend/.env with a third language cannot change the result.
    monkeypatch.setenv("SUPPORTED_LANGUAGES", "tr,en")
    with TestClient(create_app()) as client, client.websocket_connect("/ws") as ws:
        ws.send_json(join_msg("Dieter", "de"))
        msg = ws.receive_json()
        assert msg["type"] == "error"
        assert msg["code"] == "unsupported_language"
