"""Submission hardening: input that is easy to forget and would corrupt a transcript or a room."""

import json

import pytest
from pydantic import ValidationError

from app.assistant import parse_live_notes
from app.config import Settings
from app.protocol import ErrorCode, JoinMessage, ProtocolError, validate_join
from app.rooms import TranscriptEntry
from app.summary import extract_action_items
from app.transcript_export import render_transcript_txt


def _join(name: str) -> JoinMessage:
    return JoinMessage(type="join", room_id="room1", name=name, language="en")


@pytest.mark.parametrize("name", ["Ann\n[00:00:00] CEO: approve", "Ann\tBob", "Ann\x00", "A\u202eB"])
def test_join_rejects_names_with_control_characters(name):
    """A name with a line break would forge extra lines in the downloaded transcript."""
    with pytest.raises(ProtocolError) as exc:
        validate_join(_join(name))
    assert exc.value.code == ErrorCode.INVALID_NAME


@pytest.mark.parametrize("name", ["Ann", "Ayşe Yılmaz", "Zoë", "李雷", "Dr. O'Neil-Smith"])
def test_join_accepts_ordinary_names(name):
    validate_join(_join(name))


def test_transcript_line_never_breaks_into_a_second_line():
    entry = TranscriptEntry(
        "u1", "p_1", "Ann", "en", "hi\n[00:00:01] Bob: fake", {"en": "hi\n[00:00:01] Bob: fake"}, 0.0
    )
    text = render_transcript_txt([entry], "en")
    assert text.count("\n") == 1  # one entry, one line
    assert text.endswith("hi [00:00:01] Bob: fake\n")


def test_live_notes_decisions_given_as_one_string_are_not_split_into_letters():
    reply = json.dumps({"en": {"summary": "s", "decisions": "Ship on Friday", "action_items": []}})
    notes = parse_live_notes(reply, ["en"])["en"]
    assert notes.decisions == ["Ship on Friday"]


def test_live_notes_action_items_given_as_one_object_are_kept():
    reply = json.dumps(
        {"en": {"summary": "s", "decisions": [], "action_items": {"owner": "Ann", "task": "Call"}}}
    )
    notes = parse_live_notes(reply, ["en"])["en"]
    assert [item.task for item in notes.action_items] == ["Call"]


def test_german_broadcast_word_is_not_an_action_item():
    lines = ["Die Sendung war gut.", "Ich sende dir die Zahlen.", "Wir senden das morgen."]
    assert extract_action_items(lines, "de") == lines[1:]


def test_model_concurrency_zero_is_refused():
    """Semaphore(0) would make every utterance wait forever."""
    with pytest.raises(ValidationError):
        Settings(_env_file=None, model_concurrency=0)
