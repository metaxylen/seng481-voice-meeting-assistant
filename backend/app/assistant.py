"""Live AI meeting assistant (T-41): rolling notes during the meeting and "ask the meeting".

Two outputs, both made from the transcript so far:

- `live_summary`: a short summary, the decisions and the action items (with owners), refreshed
  after new speech at most once per LIVE_SUMMARY_INTERVAL_S per room. One Gemini call makes the
  notes for every language in the room at once, so a room costs one call per interval.
- `answer`: a reply to one person's `ask`, in their language, sent to them only.

Backends (ASSISTANT_BACKEND): Gemini when a key is set, "mock" for demos and tests (simple local
rules, no network), "off" when there is no key: the panel then says it needs a Gemini key.
Every model call runs in a thread, off the event loop.
"""

import asyncio
import json
import logging
import re
import time
from collections import deque
from dataclasses import dataclass, field

from app import summary
from app.config import Settings
from app.languages import LANGUAGES
from app.protocol import (
    ActionItem,
    AnswerMessage,
    AskMessage,
    LiveSummaryMessage,
    to_json,
)
from app.rooms import Participant, Room, TranscriptEntry

logger = logging.getLogger(__name__)

LIVE_SUMMARY_INTERVAL_S = 30.0  # at most one notes refresh (one Gemini call) per room this often
MAX_PROMPT_LINES = 300  # the latest lines of a long meeting are what matter for live notes
MAX_ITEMS = 8  # decisions and action items each
MAX_ITEM_CHARS = 300
ASKS_PER_MINUTE = 6  # per person; one question at a time

OFF_TEXT = "AI assistant needs a Gemini key."
NO_SPEECH_ANSWER = "Nobody has said anything yet, so there is nothing to answer from."
NOT_FOUND_ANSWER = "I could not find that in what was said so far."
FAILED_ANSWER = "The assistant could not answer right now. Try again in a moment."
BUSY_ANSWER = "One question at a time: wait for the answer, then ask again."


@dataclass
class LiveNotes:
    text: str
    decisions: list[str] = field(default_factory=list)
    action_items: list[ActionItem] = field(default_factory=list)


def assistant_mode(settings: Settings) -> str:
    """'gemini', 'mock' or 'off'."""
    backend = settings.assistant_backend
    if backend in ("gemini", "mock", "off"):
        return backend
    if settings.gemini_api_key and not settings.mock_models:
        return "gemini"
    return "off"


def _language_name(code: str) -> str:
    return LANGUAGES[code].name if code in LANGUAGES else code


def _clip(text: str) -> str:
    text = " ".join(str(text).split())
    return text[:MAX_ITEM_CHARS]


def _spoken_lines(entries: list[TranscriptEntry]) -> list[str]:
    """What people actually said, in their own language: the model reads every language."""
    return [
        f"{e.speaker_name} ({e.source_language}): {e.source_text}"
        for e in entries[-MAX_PROMPT_LINES:]
    ]


def _read_lines(entries: list[TranscriptEntry], language: str) -> list[str]:
    return [e.translations.get(language, e.source_text) for e in entries[-MAX_PROMPT_LINES:]]


# --- Gemini ---


def _call_gemini(prompt: str, settings: Settings) -> str:
    """The only function that touches the network (shared with the end-of-meeting summary)."""
    return summary._call_gemini(prompt, settings, summary.ANSWER_DEADLINE_S)


def build_live_prompt(entries: list[TranscriptEntry], languages: list[str]) -> str:
    names = ", ".join(f"{code} ({_language_name(code)})" for code in languages)
    transcript = "\n".join(_spoken_lines(entries))
    return (
        "You take live notes for a meeting that is still going on. People speak different "
        "languages; each line says who spoke and in which language.\n"
        f"Write the notes in each of these languages: {names}.\n"
        "For each language give: a summary of the meeting so far in 2 to 4 short sentences; "
        "the decisions that were made; and the action items, each with the owner (the person's "
        "name exactly as written in the transcript, or null if nobody took it), the task, and "
        "the due date or time as said (or null). Only include what was actually said.\n"
        "Answer with JSON only, no other text, in exactly this shape:\n"
        '{"<language code>": {"summary": "...", "decisions": ["..."], '
        '"action_items": [{"owner": "Name or null", "task": "...", "due": "... or null"}]}}\n\n'
        f"Transcript:\n{transcript}"
    )


def _json_object(text: str) -> dict:
    text = text.strip()
    fenced = re.match(r"^```(?:json)?\s*(.*?)\s*```$", text, re.DOTALL)
    if fenced:
        text = fenced.group(1)
    data = json.loads(text)
    if not isinstance(data, dict):
        raise TypeError("expected a JSON object")
    return data


def _optional(value) -> str | None:
    if value is None:
        return None
    text = _clip(value)
    return None if not text or text.lower() in ("null", "none") else text


def _as_list(value) -> list:
    """Gemini sometimes returns one item instead of a list of one."""
    if value is None:
        return []
    return value if isinstance(value, list) else [value]


def parse_live_notes(text: str, languages: list[str]) -> dict[str, LiveNotes]:
    """Gemini's JSON to notes per language. Languages that are missing or malformed are skipped."""
    data = _json_object(text)
    notes: dict[str, LiveNotes] = {}
    for code in languages:
        block = data.get(code)
        if not isinstance(block, dict):
            continue
        summary_text = _clip(block.get("summary") or "")
        if not summary_text:
            continue
        decisions = [_clip(d) for d in _as_list(block.get("decisions")) if isinstance(d, str)]
        items = []
        for raw in _as_list(block.get("action_items")):
            if not isinstance(raw, dict) or not _optional(raw.get("task")):
                continue
            items.append(
                ActionItem(
                    owner=_optional(raw.get("owner")),
                    task=_clip(raw["task"]),
                    due=_optional(raw.get("due")),
                )
            )
        notes[code] = LiveNotes(
            summary_text, [d for d in decisions if d][:MAX_ITEMS], items[:MAX_ITEMS]
        )
    return notes


def build_answer_prompt(entries: list[TranscriptEntry], question: str, language: str) -> str:
    transcript = "\n".join(_spoken_lines(entries))
    return (
        "You answer questions about a meeting that is still going on, using only the transcript "
        "below. Each line says who spoke and in which language.\n"
        f"Answer in {_language_name(language)}, in one to three short sentences. If the "
        "transcript does not answer the question, say so plainly; do not guess.\n\n"
        f"Transcript:\n{transcript}\n\nQuestion: {question}"
    )


# --- Mock: simple local rules, no network ---

_DECISION = re.compile(
    r"(?<!\w)(?:decided|agreed|decision|we'll go with|we will go with|karar|anlaştık|"
    r"kabul ettik|beschlossen|entschieden|einig)",
)
_DUE = re.compile(
    r"(?<!\w)(?:by )?(?:tomorrow|today|tonight|next week|monday|tuesday|wednesday|thursday|"
    r"friday|saturday|sunday|yarın|bugün|haftaya|pazartesi|salı|çarşamba|perşembe|cuma|"
    r"cumartesi|pazar|morgen|heute|nächste woche|montag|dienstag|mittwoch|donnerstag|freitag)"
    r"(?!\w)",
)
_WORD = re.compile(r"\w+")


def mock_live_notes(entries: list[TranscriptEntry], language: str) -> LiveNotes:
    lines = _read_lines(entries, language)
    text = summary.extractive_summary(lines, max_sentences=2)
    decisions = [line for line in lines if _DECISION.search(line.lower())][-MAX_ITEMS:]
    items: list[ActionItem] = []
    for entry, line in zip(entries[-MAX_PROMPT_LINES:], lines, strict=True):
        for sentence in summary.extract_action_items([line], language):
            due = _DUE.search(sentence.lower())
            items.append(
                ActionItem(
                    owner=entry.speaker_name,
                    task=_clip(sentence),
                    due=due.group(0) if due else None,
                )
            )
    return LiveNotes(text, decisions, items[-MAX_ITEMS:])


def mock_answer(entries: list[TranscriptEntry], question: str, language: str) -> str:
    """The line that shares the most words with the question."""
    wanted = {w for w in _WORD.findall(question.lower()) if len(w) > 3}
    best, best_score = None, 0
    for entry, line in zip(entries, _read_lines(entries, language), strict=False):
        score = len(wanted & set(_WORD.findall(line.lower())))
        if score > best_score:
            best, best_score = f"{entry.speaker_name}: {line}", score
    return f"From the meeting: {best}" if best else NOT_FOUND_ANSWER


# --- Entry points (blocking: call them in a thread) ---


def make_live_notes(
    entries: list[TranscriptEntry], languages: list[str], settings: Settings
) -> dict[str, LiveNotes]:
    mode = assistant_mode(settings)
    if mode == "off" or not entries or not languages:
        return {}
    if mode == "mock":
        return {code: mock_live_notes(entries, code) for code in languages}
    return parse_live_notes(_call_gemini(build_live_prompt(entries, languages), settings), languages)


def answer_question(
    entries: list[TranscriptEntry], question: str, language: str, settings: Settings
) -> str:
    mode = assistant_mode(settings)
    if mode == "off":
        return OFF_TEXT
    if not entries:
        return NO_SPEECH_ANSWER
    if mode == "mock":
        return mock_answer(entries, question, language)
    try:
        text = _call_gemini(build_answer_prompt(entries, question, language), settings).strip()
    except Exception:
        logger.warning("Gemini answer failed", exc_info=True)
        return FAILED_ANSWER
    return text or FAILED_ANSWER


# --- Live notes in a room ---


def _readers(room: Room) -> list[Participant]:
    """People in the meeting see the panel; audience phones and the stage do not."""
    return [p for p in room.participants.values() if not p.viewer]


def live_summary_message(notes: LiveNotes, language: str, ts: float) -> dict:
    return to_json(
        LiveSummaryMessage(
            language=language,
            text=notes.text,
            decisions=notes.decisions,
            action_items=notes.action_items,
            ts=ts,
        )
    )


async def refresh_live_summary(room: Room, settings: Settings) -> None:
    """Make fresh notes from the transcript and send each reader the notes in their language."""
    if room.ended or assistant_mode(settings) == "off":
        return
    entries = list(room.entries)
    languages = sorted({p.language for p in _readers(room)})
    if not entries or not languages or len(entries) == room.live_summary_entries:
        return  # nothing new was said since the last notes
    room.live_summary_last = time.monotonic()
    room.live_summary_entries = len(entries)
    try:
        notes = await asyncio.to_thread(make_live_notes, entries, languages, settings)
    except Exception:
        logger.warning("live summary failed; the previous notes stay", exc_info=True)
        return
    if room.ended:
        return
    ts = time.time()
    for code, note in notes.items():
        room.live_summaries[code] = live_summary_message(note, code, ts)
    for reader in _readers(room):
        message = room.live_summaries.get(reader.language)
        if message is None:
            continue
        try:
            await reader.send(message)
        except Exception:  # noqa: BLE001 - one closed socket must not stop the others
            logger.debug("live summary send to %s failed", reader.participant_id)


async def _refresh_later(room: Room, settings: Settings, delay: float) -> None:
    try:
        await asyncio.sleep(delay)
        room.live_summary_task = None  # speech during the refresh schedules the next one
        await refresh_live_summary(room, settings)
    except Exception:
        room.live_summary_task = None
        logger.exception("live summary refresh failed")


def schedule_live_summary(room: Room, settings: Settings) -> None:
    """Call after new speech. Quiet room: notes now; otherwise one refresh when the interval ends."""
    if room.ended or assistant_mode(settings) == "off" or room.live_summary_task is not None:
        return
    wait = LIVE_SUMMARY_INTERVAL_S - (time.monotonic() - room.live_summary_last)
    room.live_summary_task = asyncio.create_task(_refresh_later(room, settings, max(wait, 0.0)))


async def send_latest_live_summary(room: Room, participant: Participant) -> None:
    """A late joiner sees the notes so far at once, if there are some in their language."""
    message = room.live_summaries.get(participant.language)
    if message is not None and not participant.viewer:
        await participant.send(message)


# --- Ask the meeting ---


class AskLimiter:
    """Per connection: one question at a time and at most ASKS_PER_MINUTE."""

    def __init__(self) -> None:
        self.busy = False
        self.times: deque[float] = deque()

    def allow(self, now: float) -> bool:
        while self.times and now - self.times[0] >= 60:
            self.times.popleft()
        if self.busy or len(self.times) >= ASKS_PER_MINUTE:
            return False
        self.busy = True
        self.times.append(now)
        return True


async def handle_ask(
    room: Room, asker: Participant, msg: AskMessage, settings: Settings, limiter: AskLimiter
) -> None:
    if not limiter.allow(time.monotonic()):
        await _send_answer(asker, msg.question_id, BUSY_ANSWER)
        return
    try:
        try:
            text = await asyncio.to_thread(
                answer_question, list(room.entries), msg.question, asker.language, settings
            )
        except Exception:
            logger.warning("answer failed", exc_info=True)
            text = FAILED_ANSWER
        await _send_answer(asker, msg.question_id, text)
    finally:
        limiter.busy = False


async def _send_answer(asker: Participant, question_id: str, text: str) -> None:
    await asker.send(
        to_json(AnswerMessage(question_id=question_id, language=asker.language, text=text))
    )
