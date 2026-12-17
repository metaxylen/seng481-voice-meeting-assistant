"""Render a room's transcript entries as plain text for download."""

from datetime import datetime, tzinfo

from app.rooms import TranscriptEntry


def render_transcript_txt(
    entries: list[TranscriptEntry], language: str, tz: tzinfo | None = None
) -> str:
    """One line per entry, `[HH:MM:SS] Speaker: text`, in `language` (source text as fallback)."""
    lines = []
    for entry in entries:
        # One entry is one line, whatever the text contains.
        text = " ".join(entry.translations.get(language, entry.source_text).split())
        stamp = datetime.fromtimestamp(entry.ts, tz).strftime("%H:%M:%S")
        lines.append(f"[{stamp}] {entry.speaker_name}: {text}")
    return "".join(f"{line}\n" for line in lines)
