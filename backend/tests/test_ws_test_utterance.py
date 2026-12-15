"""Pre-join check: `test_utterance` is answered only to the sender and never enters a room."""

import base64
import threading

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.services import build_services
from app.stt import MockTranscriber, TranscriptResult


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
        for i in range(5):  # more than the bad-attempt limit would allow if they counted
            ws.send_json(make_test_msg(utterance_id=f"t{i}"))
            assert ws.receive_json()["type"] == "test_result"
        # Over the test limit is refused with test_limit, and the socket stays open for a join.
        ws.send_json(make_test_msg(utterance_id="t5"))
        assert ws.receive_json()["code"] == "test_limit"
        ws.send_json(join_msg("Ayse", "tr"))
        assert ws.receive_json()["type"] == "joined"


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

        # Bob tests on a separate unjoined socket (the ready screen); the room never hears of it.
        with client.websocket_connect("/ws") as ready:
            ready.send_json(make_test_msg(language="en", target_languages=["tr"]))
            assert ready.receive_json()["type"] == "test_result"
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


class GatedTranscriber(MockTranscriber):
    """Blocks inside transcribe() until the test opens the gate, to hold a test in flight."""

    def __init__(self):
        self.entered = threading.Event()
        self.gate = threading.Event()

    def transcribe(self, audio, mime_type, language):
        self.entered.set()
        assert self.gate.wait(10), "gate never opened"
        return TranscriptResult(text="mock transcript", language=language, duration_s=1.0)


def test_second_test_while_one_runs_is_test_busy():
    services = build_services(Settings())
    gated = GatedTranscriber()
    services.transcriber = gated
    with TestClient(create_app(services=services)) as client, client.websocket_connect("/ws") as ws:
        ws.send_json(make_test_msg(utterance_id="first"))
        assert gated.entered.wait(10)
        ws.send_json(make_test_msg(utterance_id="second"))
        busy = ws.receive_json()
        assert busy["type"] == "error"
        assert busy["code"] == "test_busy"
        assert busy["utterance_id"] == "second"
        gated.gate.set()
        first = ws.receive_json()
        assert first["type"] == "test_result"
        assert first["utterance_id"] == "first"
        # Once the first one is done a new one is accepted, and the busy one did not use a slot.
        ws.send_json(make_test_msg(utterance_id="third"))
        assert ws.receive_json()["utterance_id"] == "third"


def test_busy_refusals_do_not_use_up_the_limit():
    services = build_services(Settings())
    gated = GatedTranscriber()
    services.transcriber = gated
    with TestClient(create_app(services=services)) as client, client.websocket_connect("/ws") as ws:
        ws.send_json(make_test_msg(utterance_id="t0"))
        assert gated.entered.wait(10)
        for i in range(10):
            ws.send_json(make_test_msg(utterance_id=f"x{i}"))
            assert ws.receive_json()["code"] == "test_busy"
        gated.gate.set()
        assert ws.receive_json()["utterance_id"] == "t0"
        for i in range(1, 5):  # four more allowed: five in total
            ws.send_json(make_test_msg(utterance_id=f"t{i}"))
            assert ws.receive_json()["type"] == "test_result"


def test_sixth_test_on_one_socket_is_test_limit():
    with TestClient(create_app()) as client, client.websocket_connect("/ws") as ws:
        for i in range(5):
            ws.send_json(make_test_msg(utterance_id=f"t{i}"))
            assert ws.receive_json()["type"] == "test_result"
        ws.send_json(make_test_msg(utterance_id="t5"))
        err = ws.receive_json()
        assert err["type"] == "error"
        assert err["code"] == "test_limit"
        assert err["utterance_id"] == "t5"


def test_failed_tests_count_toward_the_limit():
    with TestClient(create_app()) as client, client.websocket_connect("/ws") as ws:
        for i in range(5):
            ws.send_json(make_test_msg(utterance_id=f"t{i}", audio=b"silence"))
            assert ws.receive_json()["code"] == "no_speech"
        ws.send_json(make_test_msg(utterance_id="t5"))
        assert ws.receive_json()["code"] == "test_limit"


def test_limit_is_per_socket():
    with (
        TestClient(create_app()) as client,
        client.websocket_connect("/ws") as a,
        client.websocket_connect("/ws") as b,
    ):
        for i in range(5):
            a.send_json(make_test_msg(utterance_id=f"a{i}"))
            assert a.receive_json()["type"] == "test_result"
        b.send_json(make_test_msg(utterance_id="b0"))
        assert b.receive_json()["type"] == "test_result"


def test_joined_socket_cannot_run_a_test():
    services = build_services(Settings())
    with TestClient(create_app(services=services)) as client, client.websocket_connect("/ws") as ws:
        ws.send_json(join_msg("Ayse", "tr"))
        ws.receive_json()  # joined
        ws.receive_json()  # participants
        ws.send_json(make_test_msg())
        err = ws.receive_json()
        assert err["type"] == "error"
        assert err["code"] == "test_after_join"
        assert err["utterance_id"] == "t1"
