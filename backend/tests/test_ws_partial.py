import base64
import threading
import time
from contextlib import contextmanager

from fastapi.testclient import TestClient

from app.main import create_app
from app.stt import MockTranscriber, TranscriptResult


def join_msg(name, language, **extra):
    return {"type": "join", "room_id": "demo", "name": name, "language": language, **extra}


def partial(utterance_id="u1", audio=b"hello", duration_ms=1000):
    return {
        "type": "partial_audio",
        "utterance_id": utterance_id,
        "mime_type": "audio/webm",
        "audio_b64": base64.b64encode(audio).decode(),
        "duration_ms": duration_ms,
    }


def final(utterance_id="u1"):
    return {
        "type": "utterance",
        "utterance_id": utterance_id,
        "mime_type": "audio/webm",
        "audio_b64": base64.b64encode(b"hello").decode(),
        "duration_ms": 1000,
    }


@contextmanager
def open_pair(client):
    with client.websocket_connect("/ws") as a, client.websocket_connect("/ws") as b:
        a.send_json(join_msg("Ayse", "tr"))
        a.receive_json()
        a.receive_json()
        b.send_json(join_msg("Bob", "en"))
        b.receive_json()
        b.receive_json()
        a.receive_json()
        yield a, b


def test_partial_goes_to_the_whole_room_in_the_source_language():
    with TestClient(create_app()) as client, open_pair(client) as (a, b):
        a.send_json(partial("u1"))
        for ws in (a, b):  # the speaker sees their own words too
            msg = ws.receive_json()
            assert msg["type"] == "caption_partial"
            assert msg["utterance_id"] == "u1"
            assert msg["text"] == "mock transcript"  # source language, not translated
            assert msg["language"] == "tr"
            assert msg["name"] == "Ayse"
            assert msg["participant_id"].startswith("p_")


def test_partial_after_the_final_is_dropped_and_final_is_unchanged():
    with TestClient(create_app()) as client, open_pair(client) as (a, b):
        a.send_json(final("u1"))
        assert a.receive_json()["type"] == "transcript"
        assert b.receive_json()["type"] == "translation"
        a.send_json(partial("u1"))
        a.send_json(final("u2"))
        # the next thing the room hears is the final of u2, never a partial of u1
        assert a.receive_json()["utterance_id"] == "u2"
        assert b.receive_json()["utterance_id"] == "u2"


class SlowTranscriber(MockTranscriber):
    def __init__(self):
        self.release = threading.Event()
        self.calls = 0

    def transcribe(self, audio, mime_type, language):
        self.calls += 1
        self.release.wait(5)
        return TranscriptResult(text="slow words", language=language, duration_s=1.0)


def test_second_partial_is_dropped_while_one_is_running():
    app = create_app()
    slow = SlowTranscriber()
    app.state.services.transcriber = slow
    with TestClient(app) as client, open_pair(client) as (a, _b):
        a.send_json(partial("u1"))
        for _ in range(100):
            if slow.calls:
                break
            time.sleep(0.02)
        a.send_json(partial("u1", b"more"))  # arrives while the first still runs
        time.sleep(0.2)
        slow.release.set()
        assert a.receive_json()["type"] == "caption_partial"
        assert slow.calls == 1
        a.send_json(final("u1"))  # nothing else was queued: the final is the next message
        assert a.receive_json()["type"] == "transcript"


def test_partial_is_rate_limited_per_speaker():
    with TestClient(create_app()) as client, open_pair(client) as (a, _b):
        a.send_json(partial("u1"))
        assert a.receive_json()["type"] == "caption_partial"
        a.send_json(partial("u1", b"again"))  # well under 0.5 s later
        a.send_json(final("u1"))
        assert a.receive_json()["type"] == "transcript"


def test_bad_partials_are_rejected_without_a_caption():
    with TestClient(create_app()) as client, open_pair(client) as (a, _b):
        bad_b64 = partial()
        bad_b64["audio_b64"] = "***not base64***"
        too_long = partial(duration_ms=60_000)
        for bad in (bad_b64, partial(audio=b""), too_long, partial(audio=b"x" * 2_100_000)):
            a.send_json(bad)
        schema = partial()
        del schema["utterance_id"]
        a.send_json(schema)
        assert a.receive_json()["code"] == "bad_message"
        a.send_json({**partial(), "utterance_id": ""})
        assert a.receive_json()["code"] == "bad_message"
        a.send_json(final("u9"))
        assert a.receive_json()["type"] == "transcript"  # no caption_partial came before it


def test_silence_gives_no_partial_and_viewers_cannot_send_partials():
    with TestClient(create_app()) as client, open_pair(client) as (a, _b):
        a.send_json(partial("u1", b"silence"))
        a.send_json(final("u1"))
        assert a.receive_json()["type"] == "transcript"
        with client.websocket_connect("/ws") as v:
            v.send_json(join_msg("Guest", "en", viewer=True))
            v.receive_json()
            v.send_json(partial("u7"))
            assert next_of(v, "error")["code"] == "bad_message"


def test_audience_phones_skip_partials_but_the_stage_gets_them():
    with (
        TestClient(create_app()) as client,
        open_pair(client) as (a, _b),
        client.websocket_connect("/ws") as phone,
        client.websocket_connect("/ws") as stage,
    ):
        phone.send_json(join_msg("Guest", "en", viewer=True))
        stage.send_json(join_msg("Stage", "en", stage=True))
        for ws in (phone, stage):
            ws.receive_json()  # joined
        a.send_json(partial("u1"))
        assert stage_next_partial(stage)["utterance_id"] == "u1"
        a.send_json(final("u1"))
        while True:  # the phone's first caption is the final translation
            msg = phone.receive_json()
            if msg["type"] in ("translation", "caption_partial"):
                assert msg["type"] == "translation"
                break


def next_of(ws, type_):
    while True:
        msg = ws.receive_json()
        if msg["type"] == type_:
            return msg


def stage_next_partial(ws):
    return next_of(ws, "caption_partial")
