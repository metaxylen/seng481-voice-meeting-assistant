"""Translated text chat (T-60): rate limit, per-language translation, per-reader fan-out, history.

A message is translated once per language the room's people read, with the same translator and
the same model lock as the captions (`pipeline.process_utterance`). A failed translation is never
an empty message: that reader gets the original, marked `translated: false`. Audience phones and
the stage never receive chat.
"""

import asyncio
import logging
import time
from collections import deque

from app.pipeline import get_model_semaphore
from app.protocol import ChatRelayMessage, ErrorCode, ErrorMessage, to_json
from app.rooms import ChatEntry, Participant, Room
from app.services import Services

logger = logging.getLogger(__name__)

# A chat translation that takes longer goes out as the original (`translated: false`).
CHAT_TRANSLATE_TIMEOUT_S = 10.0

# History translations for late joiners run in the background; keep them referenced.
_history_tasks: set[asyncio.Task] = set()


class ChatLimiter:
    """Per connection: at most `per_minute` chat messages in any 60 seconds."""

    def __init__(self, per_minute: int) -> None:
        self.per_minute = per_minute
        self.times: deque[float] = deque()

    def allow(self, now: float) -> bool:
        while self.times and now - self.times[0] >= 60:
            self.times.popleft()
        if len(self.times) >= self.per_minute:
            return False
        self.times.append(now)
        return True


def _readers(room: Room) -> list[Participant]:
    return [p for p in room.participants.values() if not p.viewer]


async def _translate_one(entry: ChatEntry, target: str, services: Services) -> None:
    """One translation under the model lock; slow or failing leaves `target` missing (original).

    A slow call stops holding up the message after CHAT_TRANSLATE_TIMEOUT_S, but keeps the model
    lock until its thread really finishes: the models are not thread-safe (pipeline.py).
    """
    semaphore = get_model_semaphore(services.settings.model_concurrency)
    await semaphore.acquire()
    try:
        work = asyncio.ensure_future(
            asyncio.to_thread(
                services.translator.translate, entry.original, entry.source_language, target
            )
        )
    except BaseException:
        semaphore.release()
        raise
    work.add_done_callback(lambda _: semaphore.release())
    try:
        entry.translations[target] = await asyncio.wait_for(
            asyncio.shield(work), CHAT_TRANSLATE_TIMEOUT_S
        )
    except TimeoutError:
        logger.warning("chat translation to %s timed out for %s", target, entry.chat_id)
        work.add_done_callback(_consume_result)
    except Exception:
        logger.exception("chat translation to %s failed for %s", target, entry.chat_id)


def _consume_result(task: asyncio.Future) -> None:
    if not task.cancelled():
        task.exception()  # a late failure is already logged above as a timeout; keep asyncio quiet


async def _translate_into(entry: ChatEntry, languages: set[str], services: Services) -> None:
    """Fill `entry.translations` for the languages it lacks, all at once (the lock orders them)."""
    targets = sorted(languages - {entry.source_language} - set(entry.translations))
    await asyncio.gather(*(_translate_one(entry, target, services) for target in targets))


def chat_message(entry: ChatEntry, language: str) -> dict:
    translated = language != entry.source_language and language in entry.translations
    return to_json(
        ChatRelayMessage(
            id=entry.chat_id,
            participant_id=entry.participant_id,
            name=entry.name,
            source_language=entry.source_language,
            original=entry.original,
            text=entry.translations[language] if translated else entry.original,
            target_language=language,
            translated=translated,
            ts=entry.ts,
        )
    )


async def _send_quietly(participant: Participant, message: dict) -> None:
    try:
        await participant.send(message)
    except Exception:  # noqa: BLE001 - a closed socket is normal here
        logger.debug("chat send to %s failed", participant.participant_id)


async def handle_chat(
    room: Room, sender: Participant, text: str, services: Services, limiter: ChatLimiter
) -> None:
    text = text.strip()  # ChatMessage already trims; callers outside the socket may not
    if room.ended or not text:
        return
    if not limiter.allow(time.monotonic()):
        await _send_quietly(
            sender,
            to_json(
                ErrorMessage(
                    code=str(ErrorCode.CHAT_LIMIT),
                    message="Too many messages. Wait a moment, then send again.",
                )
            ),
        )
        return
    entry = ChatEntry(
        chat_id=f"c_{room.chat_next_id}",
        participant_id=sender.participant_id,
        name=sender.name,
        source_language=sender.language,
        original=text,
        translations={},
        ts=time.time(),
    )
    room.chat_next_id += 1
    await _translate_into(entry, {p.language for p in _readers(room)}, services)
    room.chat.append(entry)
    del room.chat[: max(0, len(room.chat) - services.settings.max_chat_history)]
    room.touch()
    readers = _readers(room)
    await asyncio.gather(*(_send_quietly(p, chat_message(entry, p.language)) for p in readers))


async def send_chat_history(room: Room, participant: Participant, services: Services) -> None:
    """A late joiner reads the chat so far in their own language (translated now if needed)."""
    if participant.viewer or not room.chat:
        return
    history = list(room.chat)
    for entry in history:
        await _translate_into(entry, {participant.language}, services)
    for entry in history:
        await _send_quietly(participant, chat_message(entry, participant.language))


def start_chat_history(room: Room, participant: Participant, services: Services) -> None:
    """Send the history in the background, so the join never waits for translations."""
    if participant.viewer or not room.chat:
        return
    task = asyncio.create_task(send_chat_history(room, participant, services))
    _history_tasks.add(task)
    task.add_done_callback(_history_tasks.discard)
