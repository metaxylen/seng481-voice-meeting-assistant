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


@pytest.mark.parametrize(
    "name",
    ["Ann\u2028Bob", "Ann\u2029Bob", "Ann\x85Bob", "A\u2066B", "A\u2069B", "A\u202aB", "A\x7fB"],
)
def test_join_rejects_line_separators_and_bidi_controls(name):
    with pytest.raises(ProtocolError) as exc:
        validate_join(_join(name))
    assert exc.value.code == ErrorCode.INVALID_NAME


@pytest.mark.parametrize(
    "name",
    [
        "Ann",
        "Ay\u015fe Y\u0131lmaz",
        "Zo\u00eb",
        "\u674e\u96f7",
        "Dr. O'Neil-Smith",
        "\U0001f468\u200d\U0001f469\u200d\U0001f467 Family",  # emoji ZWJ sequence
        "\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645",  # Persian with ZWNJ
        "Ann\u00a0Lee",  # no-break space
        "\u7530\u4e2d\u3000\u592a\u90ce",  # ideographic space
        "\u05d3\u05e0\u05d9\u200f",  # RLM
    ],
)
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


@pytest.mark.parametrize("value", [0, 2])
def test_model_concurrency_other_than_one_is_refused(value):
    """Semaphore(0) would make every utterance wait forever; above 1 the models race (not thread-safe)."""
    with pytest.raises(ValidationError):
        Settings(_env_file=None, model_concurrency=value)
