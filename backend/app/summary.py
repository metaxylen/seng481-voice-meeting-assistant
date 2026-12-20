"""Meeting summary: Gemini when available, a plain extractive method otherwise."""

import logging
import re
import threading
import time
from collections import Counter
from collections.abc import Sequence
from concurrent.futures import Future, ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeout
from dataclasses import dataclass

from app.config import Settings
from app.languages import LANGUAGES
from app.rooms import ChatEntry, TranscriptEntry

logger = logging.getLogger(__name__)

NO_SPEECH_TEXT = "No one spoke in this meeting."
MAX_ACTION_ITEMS = 5
GEMINI_HTTP_TIMEOUT_MS = 10_000  # per HTTP request, below the hard deadlines
SUMMARY_DEADLINE_S = 12.0  # absolute limit for the end-of-meeting summary
ANSWER_DEADLINE_S = 8.0  # absolute limit for live notes and answers
DEFAULT_BACKOFF_S = 60.0  # how long Gemini is skipped after a 429 without a retry delay
MAX_BACKOFF_S = 300.0
MAX_GEMINI_IN_FLIGHT = 3  # calls running at once; more fail fast instead of piling up threads

_SENTENCE_SPLIT = re.compile(r"(?<=[.!?])\s+|\n+")
_WORD = re.compile(r"\w+")

# English keywords match whole words (so "will" does not match "willing"). Turkish and German
# keywords are stems, so they match from a word start and may continue ("yapal" matches
# "yapalım", "schick" matches "schicke"). German must not use the English list: "will" is
# German for "want", so every "Ich will ..." would become an action item.
_EN_KEYWORDS = ["will", "need to", "should", "let's", "todo", "by tomorrow", "send", "prepare"]
_TR_KEYWORDS = ["yapal", "gönder", "hazırla", "lazım", "gerek", "unutma", "yarına kadar"]
_DE_KEYWORDS = ["müssen", "muss", "sollte", "sollen", "lasst uns", "lass uns", "schick",
                "vorbereit", "bereite", "bitte", "bis morgen"]
_EN_PATTERN = re.compile(r"(?<!\w)(?:" + "|".join(map(re.escape, _EN_KEYWORDS)) + r")(?!\w)")
_TR_PATTERN = re.compile(r"(?<!\w)(?:" + "|".join(map(re.escape, _TR_KEYWORDS)) + r")")
# "sende" and "senden" are whole words: a "sende" prefix would also match "Sender" and "Sendezeit".
_DE_PATTERN = re.compile(
    r"(?<!\w)(?:" + "|".join(map(re.escape, _DE_KEYWORDS)) + r"|sende(?:n)?(?!\w))"
)
# Languages without their own list (fr, es) use the English one.
_ACTION_PATTERNS = {"tr": _TR_PATTERN, "de": _DE_PATTERN}


@dataclass
class SummaryResult:
    text: str
    action_items: list[str]
    backend: str  # "gemini" or "extractive"
    # Why an extractive summary was used: "ai_off" (Gemini not configured or switched off) or
    # "ai_failed" (Gemini was tried and failed). None for Gemini summaries and empty meetings.
    fallback_reason: str | None = None


def _sentences(lines: list[str]) -> list[str]:
    result = []
    for line in lines:
        for part in _SENTENCE_SPLIT.split(line):
            part = part.strip()
            if part:
                result.append(part)
    return result


def _words(sentence: str) -> list[str]:
    return [w for w in _WORD.findall(sentence.lower()) if len(w) > 3]


def extractive_summary(lines: list[str], max_sentences: int = 3) -> str:
    """Top sentences by summed word frequency (words of 3 letters or fewer ignored), in order."""
    sentences = _sentences(lines)
    if not sentences or max_sentences <= 0:
        return ""
    frequency = Counter(w for s in sentences for w in _words(s))
    scores = [sum(frequency[w] for w in _words(s)) for s in sentences]
    # Highest score first; the earlier sentence wins a tie.
    best = sorted(range(len(sentences)), key=lambda i: (-scores[i], i))[:max_sentences]
    return " ".join(sentences[i] for i in sorted(best))


def extract_action_items(lines: list[str], language: str) -> list[str]:
    pattern = _ACTION_PATTERNS.get(language, _EN_PATTERN)
    items = [s for s in _sentences(lines) if pattern.search(s.lower())]
    return items[:MAX_ACTION_ITEMS]


def build_prompt(lines: list[str], language_name: str) -> str:
    transcript = "\n".join(lines)
    return (
        f"Summarize this meeting transcript in {language_name} in a few short sentences, "
        f"then list the action items as bullet points, also in {language_name}. "
        "Answer in exactly this format and nothing else:\n"
        "SUMMARY:\n<text>\nACTION ITEMS:\n- <item>\n\n"
        f"Transcript:\n{transcript}"
    )


def parse_summary_text(text: str) -> tuple[str, list[str]]:
    match = re.search(r"SUMMARY:\s*(.*?)\s*ACTION ITEMS:\s*(.*)", text, re.DOTALL)
    if match is None:
        return text.strip(), []
    items = []
    for line in match.group(2).splitlines():
        line = line.strip()
        if line.startswith(("-", "*", "•")):
            line = line[1:].strip()
        if line:
            items.append(line)
    return match.group(1).strip(), items


class GeminiUnavailable(Exception):
    """Gemini was not called, or did not answer in time (rate limit, backoff, deadline, overload)."""


_state_lock = threading.Lock()
_unavailable_until = 0.0  # time.monotonic() until which every call goes straight to the fallback
_slots = threading.BoundedSemaphore(MAX_GEMINI_IN_FLIGHT)
_executor = ThreadPoolExecutor(max_workers=MAX_GEMINI_IN_FLIGHT, thread_name_prefix="gemini")


def gemini_backoff_remaining() -> float:
    return max(0.0, _unavailable_until - time.monotonic())


def reset_gemini_state() -> None:
    global _unavailable_until
    with _state_lock:
        _unavailable_until = 0.0


def _is_rate_limited(exc: BaseException) -> bool:
    text = str(exc)
    return getattr(exc, "code", None) == 429 or "429" in text or "RESOURCE_EXHAUSTED" in text


def _retry_delay_s(exc: BaseException) -> float:
    """Seconds Gemini asked us to wait ("retryDelay": "34s", "retry in 34.5s"), else a default."""
    match = re.search(
        r"retry(?:Delay)?\W{0,6}(?:in\s+)?(\d+(?:\.\d+)?)\s*s", str(exc), re.IGNORECASE
    )
    delay = float(match.group(1)) + 1.0 if match else DEFAULT_BACKOFF_S
    return min(max(delay, 1.0), MAX_BACKOFF_S)


def _start_backoff(seconds: float) -> None:
    global _unavailable_until
    with _state_lock:
        _unavailable_until = max(_unavailable_until, time.monotonic() + seconds)
    logger.warning("Gemini rate limited: using the fallback for the next %.0f s", seconds)


def _request_gemini(prompt: str, settings: Settings) -> str:
    """The only function that touches the network."""
    from google import genai  # imported here so the module loads without the package
    from google.genai import types

    # One attempt only: the SDK's own 429 backoff can hang for minutes. A failure falls back.
    client = genai.Client(
        api_key=settings.gemini_api_key,
        http_options=types.HttpOptions(
            timeout=GEMINI_HTTP_TIMEOUT_MS,
            retry_options=types.HttpRetryOptions(attempts=1),
        ),
    )
    interaction = client.interactions.create(model=settings.gemini_model, input=prompt)
    return interaction.output_text


def _run_slot(prompt: str, settings: Settings) -> str:
    try:
        return _request_gemini(prompt, settings)
    except BaseException as exc:
        if _is_rate_limited(exc):
            _start_backoff(_retry_delay_s(exc))
        raise
    finally:
        _slots.release()


def _call_gemini(prompt: str, settings: Settings, deadline_s: float | None = None) -> str:
    """Blocking Gemini call with a hard deadline. Raises (never hangs) so callers fall back."""
    deadline_s = SUMMARY_DEADLINE_S if deadline_s is None else deadline_s
    remaining = gemini_backoff_remaining()
    if remaining > 0:
        raise GeminiUnavailable(f"Gemini is rate limited for another {remaining:.0f} s")
    if not _slots.acquire(blocking=False):
        raise GeminiUnavailable("too many Gemini calls in flight")
    try:
        future: Future[str] = _executor.submit(_run_slot, prompt, settings)
    except BaseException:
        _slots.release()
        raise
    try:
        return future.result(timeout=deadline_s)
    except FutureTimeout:
        raise GeminiUnavailable(f"Gemini did not answer within {deadline_s:.0f} s") from None


def _use_gemini(settings: Settings) -> bool:
    if settings.summary_backend == "gemini":
        return True
    return (
        settings.summary_backend == "auto"
        and bool(settings.gemini_api_key)
        and not settings.mock_models
    )


def summary_lines(
    entries: list[TranscriptEntry], language: str, chat: Sequence[ChatEntry] = ()
) -> list[str]:
    """What the summary reads: captions and chat (T-60) in time order, in `language`."""
    rows = [(e.ts, f"{e.speaker_name}: {e.translations.get(language, e.source_text)}") for e in entries]
    rows += [
        (c.ts, f"{c.name} (chat): {c.translations.get(language, c.original)}") for c in chat
    ]
    rows.sort(key=lambda row: row[0])
    return [line for _, line in rows]


def summarize_meeting(
    entries: list[TranscriptEntry],
    language: str,
    settings: Settings,
    chat: Sequence[ChatEntry] = (),
) -> SummaryResult:
    if not entries and not chat:
        return SummaryResult(NO_SPEECH_TEXT, [], "extractive")
    lines = summary_lines(entries, language, chat)
    reason = "ai_off"
    if _use_gemini(settings):
        try:
            language_name = LANGUAGES[language].name if language in LANGUAGES else language
            text, items = parse_summary_text(
                _call_gemini(build_prompt(lines, language_name), settings)
            )
            if not text:
                raise ValueError("Gemini returned an empty summary")
            return SummaryResult(text, items, "gemini")
        except Exception:
            logger.warning("Gemini summary failed, using the extractive summary", exc_info=True)
            reason = "ai_failed"
    return SummaryResult(
        extractive_summary(lines), extract_action_items(lines, language), "extractive", reason
    )
