"""Pre-join check: `test_utterance` is answered only to the sender and never enters a room."""

import base64

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.services import build_services


def join_msg(name, language, room="demo"):
    return {"type": "join", "room_id": room, "name": name, "language": language}


def make_test_msg(audio=b"hello", **extra):
    msg = {
        "type": "test_utterance",
        "utterance_id": "t1",
        "mime_type": "audio/webm",
        "audio_b64": base64.b64encode(audio).decode(),
        "duration_ms": 1000,
        "language": "tr",
        "target_languages": ["en"],
    }
    msg.update(extra)
    return msg


def test_before_join_gets_a_test_result():
    with TestClient(create_app()) as client, client.websocket_connect("/ws") as ws:
        ws.send_json(make_test_msg())
        result = ws.receive_json()
    assert result["type"] == "test_result"
    assert result["utterance_id"] == "t1"
    assert result["language"] == "tr"
    assert result["text"] == "mock transcript"
    assert result["translations"] == {"en": "[en] mock transcript"}
    assert set(result["timings_ms"]) == {"stt", "translate", "total"}


def test_unjoined_test_does_not_count_as_a_bad_attempt():
    with TestClient(create_app()) as client, client.websocket_connect("/ws") as ws:
        for i in range(8):  # more than MAX_BAD_ATTEMPTS
            ws.send_json(make_test_msg(utterance_id=f"t{i}"))
            assert ws.receive_json()["type"] == "test_result"


def test_test_utterance_never_reaches_the_room_or_its_transcript():
    services = build_services(Settings())
    with (
        TestClient(create_app(services=services)) as client,
        client.websocket_connect("/ws") as a,
        client.websocket_connect("/ws") as b,
    ):
        a.send_json(join_msg("Ayse", "tr"))
        a.receive_json()  # joined
        a.receive_json()  # participants
        b.send_json(join_msg("Bob", "en"))
        b.receive_json()
        b.receive_json()
        a.receive_json()  # participants (Bob joined)

        # Bob tests his mic from the ready screen (a separate, unjoined socket would do too).
        b.send_json(make_test_msg(language="en", target_languages=["tr"]))
        assert b.receive_json()["type"] == "test_result"
        # A real utterance afterwards is the first thing Ayse sees: nothing from the test came before.
        b.send_json(
            {
                "type": "utterance",
                "utterance_id": "u1",
                "mime_type": "audio/webm",
                "audio_b64": base64.b64encode(b"hi").decode(),
                "duration_ms": 1000,
            }
        )
        assert b.receive_json()["type"] == "transcript"
        first_for_ayse = a.receive_json()
        assert first_for_ayse["type"] == "translation"
        assert first_for_ayse["utterance_id"] == "u1"
        assert [e.utterance_id for e in services.rooms.get("demo").entries] == ["u1"]


def test_test_in_an_unknown_room_creates_no_room():
    services = build_services(Settings())
    with TestClient(create_app(services=services)) as client, client.websocket_connect("/ws") as ws:
        ws.send_json(make_test_msg())
        ws.receive_json()
    assert len(services.rooms) == 0


def test_no_speech_is_an_error_for_that_utterance():
    with TestClient(create_app()) as client, client.websocket_connect("/ws") as ws:
        ws.send_json(make_test_msg(audio=b"silence"))
        err = ws.receive_json()
    assert err["type"] == "error"
    assert err["code"] == "no_speech"
    assert err["utterance_id"] == "t1"


def test_empty_audio_is_audio_empty():
    with TestClient(create_app()) as client, client.websocket_connect("/ws") as ws:
        ws.send_json(make_test_msg(audio_b64=""))
        err = ws.receive_json()
    assert err["code"] == "audio_empty"
    assert err["utterance_id"] == "t1"


def test_too_large_audio_is_refused():
    big = Settings(max_audio_bytes=10)
    with (
        TestClient(create_app(settings=big)) as client,
        client.websocket_connect("/ws") as ws,
    ):
        ws.send_json(make_test_msg(audio=b"x" * 50))
        err = ws.receive_json()
    assert err["code"] == "audio_too_large"


def test_unsupported_spoken_language_is_refused():
    with TestClient(create_app()) as client, client.websocket_connect("/ws") as ws:
        ws.send_json(make_test_msg(language="xx"))
        err = ws.receive_json()
    assert err["code"] == "unsupported_language"
    assert err["utterance_id"] == "t1"


def test_unsupported_target_language_is_refused():
    with TestClient(create_app()) as client, client.websocket_connect("/ws") as ws:
        ws.send_json(make_test_msg(target_languages=["en", "xx"]))
        err = ws.receive_json()
    assert err["code"] == "unsupported_language"


def test_speaker_language_in_targets_is_skipped():
    with TestClient(create_app()) as client, client.websocket_connect("/ws") as ws:
        ws.send_json(make_test_msg(target_languages=["tr", "en"]))
        result = ws.receive_json()
    assert result["translations"] == {"en": "[en] mock transcript"}


def test_target_languages_default_to_none():
    msg = make_test_msg()
    del msg["target_languages"]
    with TestClient(create_app()) as client, client.websocket_connect("/ws") as ws:
        ws.send_json(msg)
        result = ws.receive_json()
    assert result["translations"] == {}
