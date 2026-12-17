import time

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.rooms import Room, TranscriptEntry
from app.transcript_export import render_transcript_srt, render_transcript_vtt

START = 1_000.0


def entry(offset, text_en="hello", source="merhaba", name="Serenay"):
    return TranscriptEntry(
        utterance_id=f"u{offset}",
        speaker_id="p_1",
        speaker_name=name,
        source_language="tr",
        source_text=source,
        translations={"en": text_en} if text_en is not None else {},
        ts=START + offset,
    )


def cues(text: str) -> list[list[str]]:
    """Blocks separated by one blank line, each split into its lines."""
    return [block.split("\n") for block in text.strip("\n").split("\n\n")]


def test_srt_numbers_cues_and_uses_comma_times():
    text = render_transcript_srt([entry(5), entry(20, "how are you")], "en", START)
    assert cues(text) == [
        ["1", "00:00:05,000 --> 00:00:06,500", "Serenay: hello"],
        ["2", "00:00:20,000 --> 00:00:21,500", "Serenay: how are you"],
    ]
    assert text.endswith("\n")


def test_vtt_has_header_and_dot_times():
    text = render_transcript_vtt([entry(3661.25)], "en", START)
    assert text.startswith("WEBVTT\n\n")
    assert cues(text.removeprefix("WEBVTT\n\n")) == [
        ["01:01:01.250 --> 01:01:02.750", "Serenay: hello"],
    ]


def test_cue_end_is_cut_at_the_next_cue():
    long_text = "x" * 90  # 6 s of reading time
    text = render_transcript_srt([entry(0, long_text), entry(2)], "en", START)
    assert cues(text)[0][1] == "00:00:00,000 --> 00:00:02,000"


def test_reading_time_is_capped_at_seven_seconds():
    text = render_transcript_srt([entry(0, "y" * 500)], "en", START)
    assert cues(text)[0][1] == "00:00:00,000 --> 00:00:07,000"


def test_cue_lasts_at_least_half_a_second_even_when_the_next_one_is_close():
    text = render_transcript_srt([entry(1), entry(1.1)], "en", START)
    assert cues(text)[0][1] == "00:00:01,000 --> 00:00:01,500"


def test_entry_before_room_start_is_clamped_to_zero():
    text = render_transcript_srt([entry(-3)], "en", START)
    assert cues(text)[0][1].startswith("00:00:00,000 -->")


def test_falls_back_to_source_text_when_language_missing():
    text = render_transcript_srt([entry(0, text_en=None)], "en", START)
    assert cues(text)[0][2] == "Serenay: merhaba"


def test_line_breaks_in_text_cannot_end_a_cue():
    text = render_transcript_srt([entry(0, "one\n\ntwo")], "en", START)
    assert cues(text)[0][2] == "Serenay: one two"


def test_no_entries_gives_empty_srt_and_header_only_vtt():
    assert render_transcript_srt([], "en", START) == ""
    assert render_transcript_vtt([], "en", START) == "WEBVTT\n"


def test_room_records_when_it_was_created():
    before = time.time()
    room = Room("demo")
    assert before <= room.created_at <= time.time()


@pytest.fixture
def app_with_room():
    app = create_app()
    with TestClient(app) as client:
        room = app.state.services.rooms.get_or_create("demo")
        room.created_at = START
        room.entries.append(entry(5))
        yield client


@pytest.mark.parametrize(
    ("fmt", "content_type", "first_line"),
    [
        ("srt", "application/x-subrip; charset=utf-8", "1"),
        ("vtt", "text/vtt; charset=utf-8", "WEBVTT"),
        ("txt", "text/plain; charset=utf-8", None),
    ],
)
def test_endpoint_serves_each_format(app_with_room, fmt, content_type, first_line):
    response = app_with_room.get("/rooms/demo/transcript", params={"lang": "en", "format": fmt})
    assert response.status_code == 200
    assert response.headers["content-type"] == content_type
    assert f'filename="transcript-demo-en.{fmt}"' in response.headers["content-disposition"]
    if first_line is not None:
        assert response.text.split("\n")[0] == first_line
    assert "Serenay: hello" in response.text


def test_endpoint_defaults_to_txt(app_with_room):
    response = app_with_room.get("/rooms/demo/transcript", params={"lang": "en"})
    assert 'filename="transcript-demo-en.txt"' in response.headers["content-disposition"]


def test_endpoint_rejects_unknown_format(app_with_room):
    response = app_with_room.get("/rooms/demo/transcript", params={"lang": "en", "format": "pdf"})
    assert response.status_code == 400
