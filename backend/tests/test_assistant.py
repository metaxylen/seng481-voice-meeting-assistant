"""T-41: the live AI meeting assistant. Gemini is mocked in every test (no network)."""

import asyncio
import base64
import json
import time

import pytest
from fastapi.testclient import TestClient

from app import assistant
from app.assistant import (
    BUSY_ANSWER,
    FAILED_ANSWER,
    NO_SPEECH_ANSWER,
    NOT_FOUND_ANSWER,
    OFF_TEXT,
    AskLimiter,
    answer_question,
    assistant_mode,
    make_live_notes,
    mock_answer,
    mock_live_notes,
    parse_live_notes,
    refresh_live_summary,
    schedule_live_summary,
)
from app.config import Settings
from app.main import create_app
from app.rooms import Room, TranscriptEntry


def _entry(i, name, language, text, translations=None):
    return TranscriptEntry(
        utterance_id=f"u{i}",
        speaker_id=f"p_{i}",
        speaker_name=name,
        source_language=language,
        source_text=text,
        translations=translations or {},
        ts=1765000000.0 + i,
    )


ENTRIES = [
    _entry(1, "Doruk", "en", "We decided to keep the budget at 500 euros."),
    _entry(2, "Serenay", "tr", "Slaytları cuma gününe kadar hazırlamam lazım.",
           {"en": "I need to prepare the slides by Friday."}),
    _entry(3, "Doruk", "en", "I will send the invite tomorrow."),
]

GEMINI_JSON = {
    "en": {
        "summary": "The team set the budget and split the work.",
        "decisions": ["Budget stays at 500 euros"],
        "action_items": [
            {"owner": "Serenay", "task": "Prepare the slides", "due": "Friday"},
            {"owner": "null", "task": "Book a room", "due": None},
        ],
    },
    "tr": {
        "summary": "Ekip bütçeyi belirledi ve işi paylaştı.",
        "decisions": ["Bütçe 500 euro kalıyor"],
        "action_items": [{"owner": "Doruk", "task": "Daveti gönder", "due": "yarın"}],
    },
}


def _settings(**overrides) -> Settings:
    return Settings(**overrides)


# --- which backend runs ---


@pytest.mark.parametrize(
    ("overrides", "mode"),
    [
        ({"assistant_backend": "auto", "gemini_api_key": "", "mock_models": False}, "off"),
        ({"assistant_backend": "auto", "gemini_api_key": "k", "mock_models": True}, "off"),
        ({"assistant_backend": "auto", "gemini_api_key": "k", "mock_models": False}, "gemini"),
        ({"assistant_backend": "mock"}, "mock"),
        ({"assistant_backend": "off", "gemini_api_key": "k", "mock_models": False}, "off"),
        ({"assistant_backend": "gemini"}, "gemini"),
    ],
)
def test_assistant_mode(overrides, mode):
    assert assistant_mode(_settings(**overrides)) == mode


# --- Gemini (mocked) ---


def test_parse_live_notes_reads_every_language_and_cleans_items():
    text = "```json\n" + json.dumps(GEMINI_JSON) + "\n```"
    notes = parse_live_notes(text, ["en", "tr"])
    assert notes["en"].text == "The team set the budget and split the work."
    assert notes["en"].decisions == ["Budget stays at 500 euros"]
    first, second = notes["en"].action_items
    assert (first.owner, first.task, first.due) == ("Serenay", "Prepare the slides", "Friday")
    assert second.owner is None and second.due is None  # "null" as a string means nobody
    assert notes["tr"].action_items[0].owner == "Doruk"


def test_parse_live_notes_skips_missing_or_broken_languages():
    data = {"en": GEMINI_JSON["en"], "tr": "not an object", "de": {"summary": ""}}
    notes = parse_live_notes(json.dumps(data), ["en", "tr", "de", "fr"])
    assert list(notes) == ["en"]


def test_parse_live_notes_rejects_text_that_is_not_json():
    with pytest.raises(ValueError):
        parse_live_notes("Here are your notes: the budget is fine.", ["en"])


def test_live_notes_make_one_gemini_call_for_all_languages(monkeypatch):
    prompts = []

    def fake(prompt, settings):
        prompts.append(prompt)
        return json.dumps(GEMINI_JSON)

    monkeypatch.setattr(assistant, "_call_gemini", fake)
    notes = make_live_notes(ENTRIES, ["en", "tr"], _settings(assistant_backend="gemini"))
    assert set(notes) == {"en", "tr"}
    assert len(prompts) == 1
    assert "en (English)" in prompts[0] and "tr (Turkish)" in prompts[0]
    assert "Serenay (tr): Slaytları cuma gününe kadar hazırlamam lazım." in prompts[0]


def test_no_gemini_call_without_a_key(monkeypatch):
    def forbidden(prompt, settings):
        raise AssertionError("Gemini must not be called")

    monkeypatch.setattr(assistant, "_call_gemini", forbidden)
    off = _settings(assistant_backend="auto", gemini_api_key="", mock_models=False)
    assert make_live_notes(ENTRIES, ["en"], off) == {}
    assert answer_question(ENTRIES, "budget?", "en", off) == OFF_TEXT


def test_answer_uses_gemini_in_the_askers_language(monkeypatch):
    prompts = []

    def fake(prompt, settings):
        prompts.append(prompt)
        return "  The budget stays at 500 euros.  "

    monkeypatch.setattr(assistant, "_call_gemini", fake)
    text = answer_question(
        ENTRIES, "What did we decide about the budget?", "en", _settings(assistant_backend="gemini")
    )
    assert text == "The budget stays at 500 euros."
    assert "Answer in English" in prompts[0]
    assert "Question: What did we decide about the budget?" in prompts[0]


def test_answer_says_so_when_gemini_fails(monkeypatch):
    def boom(prompt, settings):
        raise RuntimeError("quota")

    monkeypatch.setattr(assistant, "_call_gemini", boom)
    assert answer_question(ENTRIES, "budget?", "en", _settings(assistant_backend="gemini")) == (
        FAILED_ANSWER
    )


def test_answer_before_anyone_spoke_needs_no_model(monkeypatch):
    monkeypatch.setattr(assistant, "_call_gemini", lambda p, s: pytest.fail("no call"))
    assert answer_question([], "budget?", "en", _settings(assistant_backend="gemini")) == (
        NO_SPEECH_ANSWER
    )


# --- mock rules ---


def test_mock_notes_find_decisions_owners_and_due_dates():
    notes = mock_live_notes(ENTRIES, "en")
    assert notes.text
    assert notes.decisions == ["We decided to keep the budget at 500 euros."]
    owners = [(i.owner, i.due) for i in notes.action_items]
    assert ("Serenay", "by friday") in owners  # read in English, the listener's language
    assert ("Doruk", "tomorrow") in owners


def test_mock_answer_quotes_the_closest_line():
    assert mock_answer(ENTRIES, "who sends the invite?", "en") == (
        "From the meeting: Doruk: I will send the invite tomorrow."
    )
    assert mock_answer(ENTRIES, "what about lunch?", "en") == NOT_FOUND_ANSWER


def test_ask_limiter_allows_one_at_a_time_and_six_a_minute():
    limiter = AskLimiter()
    assert limiter.allow(0.0)
    assert not limiter.allow(1.0)  # the first is still running
    limiter.busy = False
    for t in range(2, 7):
        assert limiter.allow(float(t))
        limiter.busy = False
    assert not limiter.allow(10.0)  # six in the last minute
    assert limiter.allow(61.0)


# --- rate limit: at most one refresh per room per interval ---


class _Reader:
    def __init__(self):
        self.got = []

    async def __call__(self, message):
        self.got.append(message)


def test_refreshes_are_limited_per_room(monkeypatch):
    calls = []

    def fake(prompt, settings):
        calls.append(prompt)
        return json.dumps(GEMINI_JSON)

    monkeypatch.setattr(assistant, "_call_gemini", fake)
    monkeypatch.setattr(assistant, "LIVE_SUMMARY_INTERVAL_S", 0.2)
    settings = _settings(assistant_backend="gemini")

    async def scenario():
        room = Room("r")
        reader = _Reader()
        room.add_participant("Ann", "en", False, reader, 6)
        room.entries.append(ENTRIES[0])
        schedule_live_summary(room, settings)  # quiet room: runs at once
        await asyncio.sleep(0.05)
        assert len(calls) == 1
        for entry in ENTRIES[1:]:  # a burst of speech inside the interval
            room.entries.append(entry)
            schedule_live_summary(room, settings)
        await asyncio.sleep(0.05)
        assert len(calls) == 1  # waits for the interval
        await asyncio.sleep(0.25)
        assert len(calls) == 2  # one trailing refresh with all the new lines
        await refresh_live_summary(room, settings)
        assert len(calls) == 2  # nothing new was said: no call
        return reader.got

    got = asyncio.run(scenario())
    assert [m["type"] for m in got] == ["live_summary", "live_summary"]
    assert got[0]["language"] == "en"
    assert got[0]["action_items"][0] == {"owner": "Serenay", "task": "Prepare the slides",
                                         "due": "Friday"}


def test_a_failed_refresh_keeps_the_previous_notes(monkeypatch):
    def boom(prompt, settings):
        raise RuntimeError("quota")

    monkeypatch.setattr(assistant, "_call_gemini", boom)
    room = Room("r")
    reader = _Reader()
    room.add_participant("Ann", "en", False, reader, 6)
    room.entries.append(ENTRIES[0])
    room.live_summaries["en"] = {"type": "live_summary", "text": "old"}
    asyncio.run(refresh_live_summary(room, _settings(assistant_backend="gemini")))
    assert reader.got == []
    assert room.live_summaries["en"]["text"] == "old"


# --- over the WebSocket (mock assistant) ---


def _utterance(i=1):
    return {
        "type": "utterance",
        "utterance_id": f"u{i}",
        "mime_type": "audio/webm",
        "audio_b64": base64.b64encode(b"hello").decode(),
        "duration_ms": 1000,
    }


def _join(ws, name, language, **extra):
    ws.send_json({"type": "join", "room_id": "notes", "name": name, "language": language, **extra})
    joined = ws.receive_json()
    assert joined["type"] == "joined", joined
    return joined


def _until(ws, kind):
    for _ in range(10):
        message = ws.receive_json()
        if message["type"] == kind:
            return message
    raise AssertionError(f"no {kind} message")


@pytest.fixture
def client():
    with TestClient(create_app(_settings(assistant_backend="mock"))) as c:
        yield c


def test_joined_says_whether_the_assistant_runs(client):
    with client.websocket_connect("/ws") as ws:
        assert _join(ws, "Ann", "en")["assistant"] is True
    with TestClient(create_app(_settings())) as off, off.websocket_connect("/ws") as ws:
        assert _join(ws, "Ann", "en")["assistant"] is False  # no key: the panel explains


def test_everyone_gets_live_notes_in_their_language(client):
    with client.websocket_connect("/ws") as a, client.websocket_connect("/ws") as b:
        _join(a, "Ayse", "tr")
        a.receive_json()  # participants
        _join(b, "Bob", "en")
        b.receive_json()
        a.send_json(_utterance())
        to_a, to_b = _until(a, "live_summary"), _until(b, "live_summary")
        assert to_a["language"] == "tr" and to_b["language"] == "en"
        assert to_b["text"] and isinstance(to_b["ts"], float)
        assert set(to_b) == {"type", "language", "text", "decisions", "action_items", "ts"}

        # A late joiner sees the notes so far straight away.
        with client.websocket_connect("/ws") as c:
            _join(c, "Cem", "en")
            assert _until(c, "live_summary")["text"] == to_b["text"]


def test_ask_is_answered_to_the_asker_only(client):
    with client.websocket_connect("/ws") as a, client.websocket_connect("/ws") as b:
        _join(a, "Ayse", "tr")
        a.receive_json()
        _join(b, "Bob", "en")
        b.receive_json()
        a.receive_json()  # participants (Bob joined)
        b.send_json({"type": "ask", "question_id": "q1", "question": "what was the transcript?"})
        answer = _until(b, "answer")
        assert answer == {
            "type": "answer",
            "question_id": "q1",
            "language": "en",
            "text": NO_SPEECH_ANSWER,
        }
        # Ayse got nothing: her next message is the transcript of her own words.
        a.send_json(_utterance())
        assert a.receive_json()["type"] == "transcript"


def test_a_second_question_while_one_runs_is_refused(monkeypatch, client):
    def slow(entries, question, language, settings):
        time.sleep(0.3)
        return "done"

    monkeypatch.setattr(assistant, "answer_question", slow)
    with client.websocket_connect("/ws") as ws:
        _join(ws, "Ann", "en")
        ws.receive_json()
        ws.send_json({"type": "ask", "question_id": "q1", "question": "first?"})
        ws.send_json({"type": "ask", "question_id": "q2", "question": "second?"})
        first = _until(ws, "answer")
        second = _until(ws, "answer")
        answers = {first["question_id"]: first["text"], second["question_id"]: second["text"]}
        assert answers == {"q1": "done", "q2": BUSY_ANSWER}


@pytest.mark.parametrize("question", ["", "   ", "x" * 301])
def test_bad_questions_are_bad_messages(client, question):
    with client.websocket_connect("/ws") as ws:
        _join(ws, "Ann", "en")
        ws.receive_json()
        ws.send_json({"type": "ask", "question_id": "q1", "question": question})
        assert _until(ws, "error")["code"] == "bad_message"


def test_viewers_cannot_ask(client):
    with client.websocket_connect("/ws") as ws:
        joined = _join(ws, "Guest", "en", viewer=True)
        assert joined["assistant"] is False
        ws.send_json({"type": "ask", "question_id": "q1", "question": "budget?"})
        assert _until(ws, "error")["code"] == "bad_message"


def test_answer_times_out_to_the_failed_answer(monkeypatch):
    import threading

    from app import summary

    release = threading.Event()
    summary.reset_gemini_state()
    monkeypatch.setattr(summary, "_request_gemini", lambda p, s: release.wait(30) or "late")
    monkeypatch.setattr(summary, "ANSWER_DEADLINE_S", 0.3)
    started = time.monotonic()
    text = answer_question(ENTRIES, "What?", "en", _settings(assistant_backend="gemini"))
    release.set()
    summary.reset_gemini_state()
    assert text == assistant.FAILED_ANSWER
    assert time.monotonic() - started < 3
