"""Translated text chat (T-60): validation, rate limit, history, per-reader translation."""

import asyncio
import time

import pytest
from fastapi.testclient import TestClient

from app.chat import ChatLimiter, handle_chat, send_chat_history
from app.config import Settings
from app.main import create_app
from app.protocol import ErrorCode, ProtocolError, parse_client_message
from app.rooms import Room, RoomManager
from app.services import Services
from app.stt import MockTranscriber
from app.summary import summary_lines
from app.transcript_export import (
    render_transcript_srt,
    render_transcript_txt,
    render_transcript_vtt,
)
from app.translate import MockTranslator


class CountingTranslator:
    def __init__(self):
        self.calls: list[tuple[str, str, str]] = []

    def translate(self, text, source, target):
        self.calls.append((text, source, target))
        return f"[{target}] {text}"


class BoomTranslator:
    def translate(self, text, source, target):
        raise RuntimeError("translator crashed")


def services(translator=None, **settings) -> Services:
    return Services(
        settings=Settings(mock_models=True, **settings),
        rooms=RoomManager(),
        transcriber=MockTranscriber(),
        translator=translator or MockTranslator(),
    )


def add(room: Room, name: str, language: str, **kwargs):
    received: list[dict] = []

    async def send(message: dict) -> None:
        received.append(message)

    return room.add_participant(name, language, False, send, 10, **kwargs), received


def chat(room, sender, text, svc, limiter=None):
    limiter = limiter or ChatLimiter(svc.settings.chat_per_minute)
    asyncio.run(handle_chat(room, sender, text, svc, limiter))


def chats(messages):
    return [m for m in messages if m["type"] == "chat"]


def test_message_is_translated_for_each_reader_language():
    room = Room("r")
    ayse, a_msgs = add(room, "Ayse", "tr")
    _, b_msgs = add(room, "Bob", "en")
    _, c_msgs = add(room, "Lena", "de")
    chat(room, ayse, "  Merhaba herkes  ", services())
    [b] = chats(b_msgs)
    [c] = chats(c_msgs)
    assert b["text"] == "[en] Merhaba herkes" and b["target_language"] == "en" and b["translated"] is True
    assert c["text"] == "[de] Merhaba herkes" and c["target_language"] == "de"
    for m in (b, c):
        assert m["original"] == "Merhaba herkes"
        assert m["source_language"] == "tr"
        assert m["participant_id"] == ayse.participant_id and m["name"] == "Ayse"
        assert m["id"] == b["id"]
    # The sender sees their own message too, untranslated.
    [own] = chats(a_msgs)
    assert own["text"] == own["original"] == "Merhaba herkes" and own["translated"] is False


def test_same_language_reader_gets_original():
    room = Room("r")
    ayse, _ = add(room, "Ayse", "tr")
    _, e_msgs = add(room, "Emre", "tr")
    translator = CountingTranslator()
    chat(room, ayse, "Selam", services(translator))
    [m] = chats(e_msgs)
    assert m["text"] == m["original"] == "Selam" and m["translated"] is False
    assert translator.calls == []


def test_translation_failure_falls_back_to_original():
    room = Room("r")
    ayse, _ = add(room, "Ayse", "tr")
    _, b_msgs = add(room, "Bob", "en")
    chat(room, ayse, "Selam", services(BoomTranslator()))
    [m] = chats(b_msgs)
    assert m["text"] == "Selam" and m["original"] == "Selam"
    assert m["translated"] is False and m["target_language"] == "en"


def test_one_translator_call_per_target_language():
    room = Room("r")
    ayse, _ = add(room, "Ayse", "tr")
    for name in ("Bob", "Mark", "Sue"):
        add(room, name, "en")
    add(room, "Lena", "de")
    add(room, "Emre", "tr")
    translator = CountingTranslator()
    chat(room, ayse, "Selam", services(translator))
    assert sorted(target for _, _, target in translator.calls) == ["de", "en"]


@pytest.mark.parametrize(
    "text",
    ["", "   ", "\n\n", "x" * 501, "bad\u0007bell", "bad\u202eoverride"],
)
def test_empty_or_too_long_text_is_bad_message(text):
    import json

    with pytest.raises(ProtocolError) as exc:
        parse_client_message(json.dumps({"type": "chat", "text": text}))
    assert exc.value.code == ErrorCode.BAD_MESSAGE


def test_chat_text_is_trimmed_and_keeps_line_breaks():
    import json

    msg = parse_client_message(json.dumps({"type": "chat", "text": "  one\ntwo  "}))
    assert msg.text == "one\ntwo"
    assert parse_client_message(json.dumps({"type": "chat", "text": "x" * 500})).text == "x" * 500


def test_rate_limit_is_enforced():
    room = Room("r")
    ayse, a_msgs = add(room, "Ayse", "tr")
    _, b_msgs = add(room, "Bob", "en")
    svc = services(chat_per_minute=3)
    limiter = ChatLimiter(3)
    for i in range(4):
        chat(room, ayse, f"m{i}", svc, limiter)
    assert len(chats(b_msgs)) == 3
    errors = [m for m in a_msgs if m["type"] == "error"]
    assert [e["code"] for e in errors] == ["chat_limit"]
    assert len(room.chat) == 3
    # A minute later the limit is free again.
    assert limiter.allow(time.monotonic() + 61) is True


def test_history_is_capped():
    room = Room("r")
    ayse, _ = add(room, "Ayse", "tr")
    add(room, "Bob", "en")
    svc = services(max_chat_history=5, chat_per_minute=100)
    limiter = ChatLimiter(100)
    for i in range(8):
        chat(room, ayse, f"m{i}", svc, limiter)
    assert [e.original for e in room.chat] == ["m3", "m4", "m5", "m6", "m7"]


def test_late_joiner_gets_history_in_own_language():
    room = Room("r")
    ayse, _ = add(room, "Ayse", "tr")
    add(room, "Bob", "en")
    svc = services()
    chat(room, ayse, "Selam", svc)
    chat(room, ayse, "Nasılsınız", svc)
    lena, l_msgs = add(room, "Lena", "de")  # nobody read German when the messages were sent
    asyncio.run(send_chat_history(room, lena, svc))
    history = chats(l_msgs)
    assert [m["text"] for m in history] == ["[de] Selam", "[de] Nasılsınız"]
    assert all(m["target_language"] == "de" and m["translated"] for m in history)
    # The German copy is kept: the next German joiner needs no new translation.
    assert room.chat[0].translations["de"] == "[de] Selam"


def test_viewers_and_stage_never_receive_chat():
    room = Room("r")
    ayse, _ = add(room, "Ayse", "tr")
    _, phone = add(room, "Guest", "en", viewer=True)
    _, stage = add(room, "Stage", "en", stage=True)
    translator = CountingTranslator()
    chat(room, ayse, "Selam", services(translator))
    asyncio.run(send_chat_history(room, room.participants[[*room.participants][1]], services()))
    assert chats(phone) == [] and chats(stage) == []
    assert translator.calls == []  # nobody but viewers reads English: no translation needed


def test_a_viewer_cannot_send_chat():
    with TestClient(create_app()) as client, client.websocket_connect("/ws") as ws:
        ws.send_json({"type": "join", "room_id": "chatv", "name": "Guest", "language": "en", "viewer": True})
        assert ws.receive_json()["type"] == "joined"
        ws.send_json({"type": "chat", "text": "hi"})
        while True:
            m = ws.receive_json()
            if m["type"] == "error":
                break
        assert m["code"] == "bad_message"


def test_chat_is_in_transcript_download():
    with (
        TestClient(create_app()) as client,
        client.websocket_connect("/ws") as a,
        client.websocket_connect("/ws") as b,
    ):
        a.send_json({"type": "join", "room_id": "chatdl", "name": "Ayse", "language": "tr"})
        assert a.receive_json()["type"] == "joined"
        b.send_json({"type": "join", "room_id": "chatdl", "name": "Bob", "language": "en"})
        assert b.receive_json()["type"] == "joined"
        a.send_json({"type": "chat", "text": "Merhaba"})
        while True:
            m = b.receive_json()
            if m["type"] == "chat":
                break
        assert m["text"] == "[en] Merhaba"
        res = client.get("/rooms/chatdl/transcript", params={"lang": "en"})
        assert res.status_code == 200
        assert "Ayse (chat): [en] Merhaba" in res.text
        for fmt in ("srt", "vtt"):
            sub = client.get("/rooms/chatdl/transcript", params={"lang": "en", "format": fmt})
            assert "Merhaba" not in sub.text


def test_chat_is_not_in_srt_or_vtt():
    room = Room("r")
    ayse, _ = add(room, "Ayse", "tr")
    add(room, "Bob", "en")
    chat(room, ayse, "Selam", services())
    txt = render_transcript_txt(room.entries, "en", chat=room.chat)
    assert "Ayse (chat): [en] Selam" in txt
    assert "Selam" not in render_transcript_srt(room.entries, "en", room.created_at)
    assert "Selam" not in render_transcript_vtt(room.entries, "en", room.created_at)


def test_summary_input_includes_chat():
    room = Room("r")
    ayse, _ = add(room, "Ayse", "tr")
    add(room, "Bob", "en")
    chat(room, ayse, "Toplantı cuma günü", services())
    lines = summary_lines(room.entries, "en", room.chat)
    assert lines == ["Ayse (chat): [en] Toplantı cuma günü"]


def test_slow_translation_times_out_to_original(monkeypatch):
    import time as _time

    import app.chat as chat_module

    class SlowTranslator:
        def translate(self, text, source, target):
            _time.sleep(0.5)
            return f"[{target}] {text}"

    monkeypatch.setattr(chat_module, "CHAT_TRANSLATE_TIMEOUT_S", 0.05)
    room = Room("r")
    ayse, _ = add(room, "Ayse", "tr")
    _, b_msgs = add(room, "Bob", "en")
    chat(room, ayse, "Selam", services(SlowTranslator()))
    [m] = chats(b_msgs)
    assert m["text"] == "Selam" and m["translated"] is False
