"""Camera video (T-49): camera state and WebRTC signaling relayed over the room socket.

The server never touches media. It stores who has a camera on, tells the others, and passes each
`rtc_offer`, `rtc_answer` and `rtc_ice` to exactly one participant. Audience phones (viewers
that are not the stage) take no part in any of it.
"""

import asyncio
import logging
import time
from collections import deque
from collections.abc import Callable

from app.protocol import (
    CameraStatusMessage,
    ErrorCode,
    ErrorMessage,
    MicStatusMessage,
    RtcAnswerMessage,
    RtcAnswerRelay,
    RtcCloseMessage,
    RtcIceMessage,
    RtcIceRelay,
    RtcMessage,
    RtcOfferMessage,
    RtcOfferRelay,
    to_json,
)
from app.rooms import Participant, Room

# A healthy start of a few connections sends a few dozen rtc_* messages; more than this in one
# second from one connection means a broken client, and the extras are dropped silently.
RTC_PER_SECOND = 60

logger = logging.getLogger(__name__)


class RtcLimiter:
    """Sliding one-second window: at most `limit` messages (default RTC_PER_SECOND)."""

    def __init__(self, limit: int | None = None, clock: Callable[[], float] = time.monotonic):
        self._limit = limit
        self._clock = clock
        self._times: deque[float] = deque()

    def allow(self) -> bool:
        limit = RTC_PER_SECOND if self._limit is None else self._limit
        now = self._clock()
        while self._times and now - self._times[0] >= 1.0:
            self._times.popleft()
        if len(self._times) >= limit:
            return False
        self._times.append(now)
        return True


def rtc_capable(participant: Participant) -> bool:
    """Speakers and the stage take part in camera video; audience phones never do."""
    return not participant.viewer or participant.stage


def camera_count(room: Room) -> int:
    return sum(1 for p in room.participants.values() if p.camera_on)


async def _send_to_others(room: Room, sender_id: str, message: dict) -> None:
    """Every speaker and the stage except the sender. One broken socket must not stop the others."""
    for participant in list(room.participants.values()):
        if participant.participant_id == sender_id or not rtc_capable(participant):
            continue
        try:
            await participant.send(message)
        except Exception:  # noqa: BLE001 - same rule as Room.broadcast
            room.remove_participant(participant.participant_id)


async def handle_camera(room: Room, me: Participant, on: bool, max_cameras: int) -> dict | None:
    """Store and announce a camera change. Returns the error for the sender, or None."""
    if on == me.camera_on:
        return None  # no change: nothing stored, nothing relayed
    if on and camera_count(room) >= max_cameras:
        return to_json(
            ErrorMessage(
                code=str(ErrorCode.CAMERA_LIMIT),
                message=(
                    f"The room already has {max_cameras} cameras on. "
                    "Ask someone to turn theirs off first."
                ),
            )
        )
    if on:
        # Strictly after every camera already on: Windows' monotonic clock ticks in ~16 ms
        # steps, and the late-joiner snapshot is sorted by this value.
        latest = max(
            (p.camera_on_at for p in room.participants.values() if p.camera_on), default=0.0
        )
        me.camera_on_at = max(time.monotonic(), latest + 1e-6)
    me.camera_on = on
    message = CameraStatusMessage(participant_id=me.participant_id, on=on)
    await _send_to_others(room, me.participant_id, to_json(message))
    return None


async def relay_rtc(
    room: Room,
    me: Participant,
    msg: RtcMessage,
    limiter: RtcLimiter,
    voice_limiter: RtcLimiter | None = None,
) -> None:
    """Pass one signaling message to the participant named in `to`, or drop it silently.

    Live-voice signaling (`channel: "voice"`) has its own budget so it never starves video.
    """
    target = room.participants.get(msg.to)
    if target is None or target.participant_id == me.participant_id or not rtc_capable(target):
        return
    if not (voice_limiter if msg.channel == "voice" and voice_limiter else limiter).allow():
        return
    if isinstance(msg, RtcOfferMessage):
        relayed = RtcOfferRelay(from_id=me.participant_id, sdp=msg.sdp)
    elif isinstance(msg, RtcAnswerMessage):
        relayed = RtcAnswerRelay(from_id=me.participant_id, sdp=msg.sdp)
    else:
        assert isinstance(msg, RtcIceMessage)
        relayed = RtcIceRelay(from_id=me.participant_id, candidate=msg.candidate)
    payload = to_json(relayed)
    if msg.channel == "voice":
        payload["channel"] = "voice"  # video relays stay exactly as before
    try:
        await target.send(payload)
    except Exception:  # noqa: BLE001 - the target's own loop notices its closed socket
        room.remove_participant(target.participant_id)


async def send_camera_snapshot(room: Room, newcomer: Participant) -> None:
    """A speaker or the stage that just joined hears every camera already on, oldest first."""
    if not rtc_capable(newcomer):
        return
    on = sorted(
        (
            p
            for p in room.participants.values()
            if p.camera_on and p.participant_id != newcomer.participant_id
        ),
        key=lambda p: p.camera_on_at,
    )
    for participant in on:
        message = CameraStatusMessage(participant_id=participant.participant_id, on=True)
        await newcomer.send(to_json(message))


async def announce_departure(room: Room, participant: Participant) -> None:
    """Someone leaves: free the camera slot and tell the others to close the connection."""
    if not rtc_capable(participant):
        return
    was_on = participant.camera_on
    participant.camera_on = False
    if room.ended:
        return
    pid = participant.participant_id
    if was_on:
        await _send_to_others(room, pid, to_json(CameraStatusMessage(participant_id=pid, on=False)))
    await _send_to_others(room, pid, to_json(RtcCloseMessage(participant_id=pid)))


# A person flipping the mic button is a few changes a minute; more than this per window is a
# misbehaving client, so the extra changes are stored (the snapshot stays right) but not relayed.
MIC_MAX_CHANGES = 8
MIC_WINDOW_S = 5.0


class MicLimiter:
    """Per-connection limit on relayed `mic` changes."""

    def __init__(self, clock: Callable[[], float] = time.monotonic) -> None:
        self._clock = clock
        self._times: deque[float] = deque()

    def allow(self) -> bool:
        now = self._clock()
        while self._times and now - self._times[0] > MIC_WINDOW_S:
            self._times.popleft()
        if len(self._times) >= MIC_MAX_CHANGES:
            return False
        self._times.append(now)
        return True


async def _relay_mic(room: Room, me: Participant) -> None:
    if me.mic_on is None or me.mic_on == me.mic_sent or room.ended:
        return
    me.mic_sent = me.mic_on
    message = MicStatusMessage(participant_id=me.participant_id, on=me.mic_on)
    await _send_to_others(room, me.participant_id, to_json(message))


async def _flush_mic_later(room: Room, me: Participant) -> None:
    """After the window: relay the latest state so a rate-limited change never stays stale."""
    await asyncio.sleep(MIC_WINDOW_S)
    me.mic_flush = None
    if room.participants.get(me.participant_id) is me:
        await _relay_mic(room, me)


async def handle_mic(room: Room, me: Participant, on: bool, limiter: MicLimiter) -> None:
    """Store a microphone change and tell the other speakers and the stage (never the sender).

    Over the rate limit the state is still stored and one trailing relay sends the latest
    state once the window has passed.
    """
    if on == me.mic_on:
        return
    me.mic_on = on
    if limiter.allow():
        await _relay_mic(room, me)
    elif me.mic_flush is None:
        me.mic_flush = asyncio.create_task(_flush_mic_later(room, me))


async def send_mic_snapshot(room: Room, newcomer: Participant) -> None:
    """A speaker or the stage that just joined hears every microphone state already known."""
    if not rtc_capable(newcomer):
        return
    for p in list(room.participants.values()):
        if p.mic_on is None or p.participant_id == newcomer.participant_id:
            continue
        await newcomer.send(to_json(MicStatusMessage(participant_id=p.participant_id, on=p.mic_on)))
