from datetime import UTC

from app.rooms import TranscriptEntry
from app.transcript_export import render_transcript_txt


def make_entry(ts=3661.0, translations=None, source_text="merhaba"):
    return TranscriptEntry(
        utterance_id="u1",
        speaker_id="p_1",
        speaker_name="Serenay",
        source_language="tr",
        source_text=source_text,
        translations={"tr": "merhaba", "en": "hello"} if translations is None else translations,
        ts=ts,
    )


def test_render_uses_translation_for_requested_language():
    text = render_transcript_txt([make_entry()], "en", tz=UTC)
    assert text.splitlines()[0].endswith("Serenay: hello")


def test_render_falls_back_to_source_text():
    text = render_transcript_txt([make_entry()], "de", tz=UTC)
    assert text.splitlines()[0].endswith("Serenay: merhaba")


def test_render_formats_time():
    text = render_transcript_txt([make_entry(ts=3661.0)], "en", tz=UTC)
    assert text.startswith("[01:01:01]")
    assert text.endswith("\n")


def test_render_empty_returns_empty_string():
    assert render_transcript_txt([], "en") == ""
