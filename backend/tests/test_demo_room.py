"""The saved demo meeting replays a recording: right messages, right order, no model calls."""

import base64
import time

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.demo import replay
from app.main import create_app
from app.services import build_services


_RealRecording = replay.Recording  # the fixture below swaps in a fast copy


class _Boom:
    """Any model or TTS call during replay is a bug."""

    def __getattr__(self, name):
        def fail(*_a, **_k):
            raise AssertionError(f"{name} called during demo replay")

        return fail


@pytest.fixture(autouse=True)
def _fast(monkeypatch):
    monkeypatch.setattr(replay, "GRACE_S", 0.2)
    monkeypatch.setattr(replay, "ROUND_PAUSE_S", 0.2)
    rec = replay.Recording()
    rec.turns = [
        replay.Turn(t.speaker, t.language, t.texts, 0.05, 0.05) for t in rec.turns
    ]
    monkeypatch.setattr(replay, "Recording", lambda *a, **k: rec)


def _app():
    app = create_app()
    s = app.state.services
    s.transcriber, s.translator, s.synthesizer = _Boom(), _Boom(), _Boom()
    return app


def _join(ws, name="Reader", language="en", room="canli-demo", tts=False, **extra):
    ws.send_json(
        {"type": "join", "room_id": room, "name": name, "language": language, "tts": tts, **extra}
    )
    return ws.receive_json()


def _collect(ws, until, limit=200):
    got = []
    for _ in range(limit):
        m = ws.receive_json()
        got.append(m)
        if until(m):
            return got
    raise AssertionError("did not arrive")


def test_joined_lists_virtual_speakers():
    with TestClient(_app()) as c, c.websocket_connect("/ws") as ws:
        joined = _join(ws)
        names = {p["name"]: p["language"] for p in joined["participants"]}
        assert names == {
            "Mark": "en", "Serenay": "tr", "Lena": "de", "Lucía": "es", "Camille": "fr", "Reader": "en"
        }


def test_replay_in_order_with_speaking_and_translations_per_language():
    with TestClient(_app()) as c, c.websocket_connect("/ws") as ws:
        _join(ws, language="de")
        msgs = _collect(ws, lambda m: m["type"] == "translation" and m["speaker_name"] == "Lena")
        kinds = [(m["type"], m.get("active")) for m in msgs if m["type"] in ("speaking", "translation")]
        # speaking true, then the caption, then speaking false, for each speaker in order
        assert kinds[:3] == [("speaking", True), ("translation", None), ("speaking", False)]
        caps = [m for m in msgs if m["type"] == "translation"]
        assert [m["speaker_name"] for m in caps] == ["Mark", "Serenay", "Lena"]
        assert all(m["target_language"] == "de" for m in caps)
        assert caps[0]["translated"] and caps[0]["text"].startswith("Guten Morgen zusammen")
        assert caps[0]["source_text"].startswith("Morning everyone")
        assert not caps[2]["translated"]  # Lena speaks German: shown as is


def test_dubbing_and_original_audio_for_read_aloud_listeners():
    with TestClient(_app()) as c, c.websocket_connect("/ws") as ws:
        _join(ws, name="Ayse", language="tr", tts=True)
        msgs = _collect(ws, lambda m: m["type"] == "tts_audio" and m["utterance_id"].endswith("-1"))
        audio = [m for m in msgs if m["type"] == "tts_audio"]
        assert len(audio) == 2
        dub, original = audio  # Mark's line dubbed into Turkish, then Serenay's own voice
        assert dub["voice"] == 0 and original["voice"] is None
        for m in audio:
            assert base64.b64decode(m["audio_b64"])[:3] in (b"ID3", b"\xff\xfb", b"\xff\xf3")
        assert dub["audio_b64"] != original["audio_b64"]


def test_stage_gets_captions_in_the_other_languages():
    with TestClient(_app()) as c, c.websocket_connect("/ws") as ws:
        _join(ws, name="Stage", language="en", stage=True, viewer=True)
        msgs = _collect(ws, lambda m: m["type"] == "translation" and m["speaker_name"] == "Serenay")
        caps = [m for m in msgs if m["type"] == "translation"]
        assert {m["target_language"] for m in caps if m["speaker_name"] == "Mark"} == {"tr", "de", "es", "fr"}


def test_pauses_and_clears_when_the_room_is_empty():
    app = _app()
    services = app.state.services
    with TestClient(app) as c:
        with c.websocket_connect("/ws") as ws:
            _join(ws)
            assert services.rooms.get("canli-demo") is not None
        deadline = time.time() + 3
        while services.rooms.get("canli-demo") is not None and time.time() < deadline:
            time.sleep(0.05)
        assert services.rooms.get("canli-demo") is None
        # and it starts again for the next visitor
        with c.websocket_connect("/ws") as ws2:
            assert len(_join(ws2)["participants"]) == 6


def test_other_rooms_are_unaffected():
    with TestClient(_app()) as c, c.websocket_connect("/ws") as ws:
        joined = _join(ws, room="standup")
        assert [p["name"] for p in joined["participants"]] == ["Reader"]
        assert ws.receive_json()["type"] == "participants"


def test_virtual_speakers_do_not_use_up_the_seats():
    with TestClient(_app()) as c:
        sockets = [c.websocket_connect("/ws") for _ in range(6)]
        wss = [s.__enter__() for s in sockets]
        try:
            for i, ws in enumerate(wss):  # max_participants is 6 real people
                assert _join(ws, name=f"Person{i}")["type"] == "joined"
            with c.websocket_connect("/ws") as extra:
                assert _join(extra, name="OneTooMany")["code"] == "room_full"
        finally:
            for s in sockets:
                s.__exit__(None, None, None)


def test_disabled_by_setting():
    settings = Settings(demo_room_enabled=False)
    services = build_services(settings)
    assert services.demo is None


def test_recording_is_complete():
    rec = _RealRecording()
    assert len(rec.turns) == 20
    assert {t.speaker for t in rec.turns} == {s["name"] for s in rec.speakers}
    for i, t in enumerate(rec.turns):
        assert set(t.texts) == {"tr", "en", "de", "es", "fr"}
        assert rec.audio_b64(i, "orig")
        for lang in t.texts.keys() - {t.language}:
            assert rec.audio_b64(i, lang)
    # every clip has its length stored, so the replay can wait for it
    for t in rec.turns:
        assert set(t.audio_s) == {"orig"} | (t.texts.keys() - {t.language})
        assert all(0.5 < s < 10 for s in t.audio_s.values())


def test_speaker_stays_speaking_for_the_clip_a_read_aloud_listener_hears():
    turn = _RealRecording().turns[1]  # Serenay (tr): the German dub is longer than her own clip
    with TestClient(_app()) as c, c.websocket_connect("/ws") as ws:
        _join(ws, name="Hans", language="de", tts=True)
        room = c.app.state.services.rooms.get_or_create("canli-demo")
        player = c.app.state.services.demo
        assert player._hold(room, turn) == pytest.approx(turn.audio_s["de"])
        ws.send_json({"type": "tts", "on": False})
        ws.send_json({"type": "react", "emoji": "👍"})
        time.sleep(0.2)
        assert player._hold(room, turn) == turn.duration_s


def test_speaking_caption_and_voice_start_together_and_speaking_ends_after():
    with TestClient(_app()) as c, c.websocket_connect("/ws") as ws:
        _join(ws, name="Ayse", language="tr", tts=True)
        msgs = _collect(ws, lambda m: m["type"] == "speaking" and m["active"] is False)
        kinds = [m["type"] for m in msgs if m["type"] != "participants"]
        assert kinds[0] == "speaking" and msgs[0]["active"] is True
        assert kinds.index("translation") < kinds.index("tts_audio") < len(kinds) - 1


def test_each_dub_follows_its_own_caption_in_order():
    with TestClient(_app()) as c, c.websocket_connect("/ws") as ws:
        _join(ws, name="Ayse", language="tr", tts=True)
        msgs = _collect(ws, lambda m: m["type"] == "tts_audio" and m["utterance_id"].endswith("-4"))
        captions = [m["utterance_id"] for m in msgs if m["type"] == "translation"]
        audio = [m["utterance_id"] for m in msgs if m["type"] == "tts_audio"]
        assert audio == captions  # one clip per caption, same order, nothing skipped


def test_read_aloud_can_be_switched_on_after_joining():
    with TestClient(_app()) as c, c.websocket_connect("/ws") as ws:
        _join(ws, name="Ayse", language="tr", tts=False)
        ws.send_json({"type": "tts", "on": True})
        msgs = _collect(ws, lambda m: m["type"] == "tts_audio", limit=400)
        assert msgs[-1]["type"] == "tts_audio"
