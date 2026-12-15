"""Audience counter and live reactions: throttled and batched room broadcasts (T-39, T-40, T-44)."""

import asyncio
import logging
import time

from app.protocol import REACTION_EMOJIS, AudienceMessage, ReactionMessage, to_json
from app.rooms import Participant, Room

logger = logging.getLogger(__name__)

AUDIENCE_INTERVAL_S = 0.5  # the audience message goes out at most this often per room
REACTION_INTERVAL_S = 0.25  # reactions are collected this long, then sent as one message
REACTIONS_PER_SECOND = 5  # per sender; more are dropped silently


def audience_message(room: Room) -> dict:
    total, by_language = room.audience_counts()
    return to_json(AudienceMessage(total=total, by_language=by_language))


async def _send_audience(room: Room) -> None:
    room.audience_last_sent = time.monotonic()
    await room.broadcast(audience_message(room))


async def _send_audience_later(room: Room, delay: float) -> None:
    try:
        await asyncio.sleep(delay)
        room.audience_task = None  # a change during the send schedules the next message
        await _send_audience(room)
    except Exception:
        room.audience_task = None
        logger.exception("audience broadcast failed")


def schedule_audience(room: Room) -> None:
    """Tell the room how many viewers there are, at most once per AUDIENCE_INTERVAL_S.

    Quiet room: the message goes out at once. Inside the interval one trailing message is
    scheduled, so a burst of 80 phones joining makes about two messages a second, and the
    last one always carries the final number.
    """
    if room.audience_task is not None:
        return  # a trailing message is already scheduled and will read the latest numbers
    wait = AUDIENCE_INTERVAL_S - (time.monotonic() - room.audience_last_sent)
    room.audience_task = asyncio.create_task(_send_audience_later(room, max(wait, 0.0)))


def queue_reaction(room: Room, sender: Participant, emoji: str, now: float | None = None) -> bool:
    """Count one reaction for the next batch. False when it was dropped (rate limit, unknown)."""
    if emoji not in REACTION_EMOJIS:
        return False
    now = time.monotonic() if now is None else now
    window = sender.reaction_times
    while window and now - window[0] >= 1.0:
        window.popleft()
    if len(window) >= REACTIONS_PER_SECOND:
        return False
    window.append(now)
    if not any(p.stage for p in room.participants.values()):
        return True  # nobody to show it to
    room.reaction_counts[emoji] = room.reaction_counts.get(emoji, 0) + 1
    if room.reaction_task is None:
        room.reaction_task = asyncio.create_task(_flush_reactions(room))
    return True


async def _flush_reactions(room: Room) -> None:
    try:
        await asyncio.sleep(REACTION_INTERVAL_S)
        counts, room.reaction_counts = room.reaction_counts, {}
        room.reaction_task = None
        if not counts:
            return
        message = to_json(ReactionMessage(counts=counts))
        stage = [p for p in list(room.participants.values()) if p.stage]
        for participant in stage:
            try:
                await participant.send(message)
            except Exception:  # noqa: BLE001 - the stage socket may be gone
                room.remove_participant(participant.participant_id)
    except Exception:
        room.reaction_task = None
        logger.exception("reaction batch failed")
