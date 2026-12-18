"""Render a room's transcript entries for download: plain text, SRT or WebVTT subtitles."""

from collections.abc import Sequence
from datetime import datetime, tzinfo

from app.rooms import ChatEntry, TranscriptEntry


def render_transcript_txt(
    entries: list[TranscriptEntry],
    language: str,
    tz: tzinfo | None = None,
    chat: Sequence[ChatEntry] = (),
) -> str:
    """One line per entry, `[HH:MM:SS] Speaker: text`, in `language` (source text as fallback).

    Chat messages (T-60) are merged in time order as `[HH:MM:SS] Name (chat): text`. Subtitle
    files never contain chat: it has no timing.
    """
    rows: list[tuple[float, str, str]] = []
    for entry in entries:
        rows.append((entry.ts, entry.speaker_name, entry.translations.get(language, entry.source_text)))
    for message in chat:
        text = message.translations.get(language, message.original)
        rows.append((message.ts, f"{message.name} (chat)", text))
    rows.sort(key=lambda row: row[0])
    lines = []
    for ts, name, text in rows:
        # One entry is one line, whatever the text contains.
        stamp = datetime.fromtimestamp(ts, tz).strftime("%H:%M:%S")
        lines.append(f"[{stamp}] {name}: {' '.join(text.split())}")
    return "".join(f"{line}\n" for line in lines)


# Subtitle timing (T-47): a cue stays up for its reading time, cut where the next cue starts.
READING_CHARS_PER_SECOND = 15
MIN_CUE_SECONDS = 1.5
MAX_CUE_SECONDS = 7.0
SHORTEST_CUE_SECONDS = 0.5


def _cue_text(entry: TranscriptEntry, language: str) -> str:
    text = entry.translations.get(language, entry.source_text)
    # A blank line would end the cue early, so the cue is kept on one line.
    return f"{entry.speaker_name}: {' '.join(text.split())}"


def _cues(
    entries: list[TranscriptEntry], language: str, start_ts: float
) -> list[tuple[float, float, str]]:
    starts = [max(0.0, entry.ts - start_ts) for entry in entries]
    cues = []
    for i, entry in enumerate(entries):
        text = _cue_text(entry, language)
        reading = len(text.split(": ", 1)[1]) / READING_CHARS_PER_SECOND
        end = starts[i] + min(MAX_CUE_SECONDS, max(MIN_CUE_SECONDS, reading))
        if i + 1 < len(starts):
            end = min(end, starts[i + 1])
        cues.append((starts[i], max(end, starts[i] + SHORTEST_CUE_SECONDS), text))
    return cues


def _stamp(seconds: float, separator: str) -> str:
    ms = round(seconds * 1000)
    hours, ms = divmod(ms, 3_600_000)
    minutes, ms = divmod(ms, 60_000)
    secs, ms = divmod(ms, 1000)
    return f"{hours:02d}:{minutes:02d}:{secs:02d}{separator}{ms:03d}"


def render_transcript_srt(entries: list[TranscriptEntry], language: str, start_ts: float) -> str:
    """SRT subtitles: numbered cues, `HH:MM:SS,mmm` times counted from `start_ts`."""
    blocks = [
        f"{n}\n{_stamp(start, ',')} --> {_stamp(end, ',')}\n{text}\n"
        for n, (start, end, text) in enumerate(_cues(entries, language, start_ts), 1)
    ]
    return "\n".join(blocks)


def render_transcript_vtt(entries: list[TranscriptEntry], language: str, start_ts: float) -> str:
    """WebVTT subtitles: `WEBVTT` header, `HH:MM:SS.mmm` times counted from `start_ts`."""
    blocks = [
        f"{_stamp(start, '.')} --> {_stamp(end, '.')}\n{text}\n"
        for start, end, text in _cues(entries, language, start_ts)
    ]
    return "\n".join(["WEBVTT\n", *blocks])
