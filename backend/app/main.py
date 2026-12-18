import asyncio
import logging
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Response, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from app.assistant import (
    AskLimiter,
    assistant_mode,
    handle_ask,
    schedule_live_summary,
    send_latest_live_summary,
)
from app.audience import audience_message, queue_reaction, schedule_audience
from app.camera import (
    MicLimiter,
    RtcLimiter,
    announce_departure,
    handle_camera,
    handle_mic,
    relay_rtc,
    send_camera_snapshot,
    send_mic_snapshot,
)
from app.chat import ChatLimiter, handle_chat, start_chat_history
from app.config import Settings, get_settings
from app.pipeline import process_partial, process_utterance
from app.precheck import process_test_utterance
from app.protocol import (
    _ROOM_ID_RE,
    AskMessage,
    CameraMessage,
    ChatMessage,
    EndMeetingMessage,
    ErrorCode,
    ErrorMessage,
    JoinedMessage,
    JoinMessage,
    LeaveMessage,
    MeetingEndedMessage,
    MicMessage,
    PartialAudioMessage,
    ParticipantsMessage,
    ProtocolError,
    ReactMessage,
    RtcAnswerMessage,
    RtcIceMessage,
    RtcOfferMessage,
    SpeakingMessage,
    SpeakingStatusMessage,
    SummaryMessage,
    TestUtteranceMessage,
    TtsPreferenceMessage,
    UtteranceMessage,
    parse_client_message,
    to_json,
    validate_join,
)
from app.rooms import Participant, Room, RoomError
from app.services import Services, build_services
from app.summary import summarize_meeting
from app.transcript_export import (
    render_transcript_srt,
    render_transcript_txt,
    render_transcript_vtt,
)

MAX_BAD_ATTEMPTS = 5
# A new "speaking: true" from the same person is relayed at most this often (T-42), so a
# microphone that flickers between speech and silence cannot flood the room.
SPEAKING_MIN_INTERVAL_S = 0.3

logger = logging.getLogger(__name__)


def _task_done(tasks: set[asyncio.Task]):
    """Done-callback that drops the task reference and logs an exception instead of losing it."""

    def callback(task: asyncio.Task) -> None:
        tasks.discard(task)
        if not task.cancelled() and task.exception() is not None:
            logger.error("background task failed", exc_info=task.exception())

    return callback


def _spawn(tasks: set[asyncio.Task], coro) -> asyncio.Task:
    task = asyncio.create_task(coro)
    tasks.add(task)
    task.add_done_callback(_task_done(tasks))
    return task


async def send_json(websocket: WebSocket, message: dict) -> None:
    await websocket.send_json(message)


MAX_TESTS_PER_SOCKET = 5

# Transcript download formats (T-47) and the content type each is served with.
_TRANSCRIPT_TYPES = {
    "txt": "text/plain; charset=utf-8",
    "srt": "application/x-subrip; charset=utf-8",
    "vtt": "text/vtt; charset=utf-8",
}

_TEST_REFUSALS = {
    ErrorCode.TEST_AFTER_JOIN: "The pre-join check is only available before joining a room.",
    ErrorCode.TEST_BUSY: "A test is already running. Wait for its answer.",
    ErrorCode.TEST_LIMIT: "Too many tests on this connection. Reload the page to test again.",
}


def _test_refusal(joined: bool, running: bool, started: int) -> ErrorCode | None:
    """Why a `test_utterance` must not run now, or None when it may. A refusal costs no slot."""
    if joined:
        return ErrorCode.TEST_AFTER_JOIN
    if running:
        return ErrorCode.TEST_BUSY
    if started >= MAX_TESTS_PER_SOCKET:
        return ErrorCode.TEST_LIMIT
    return None


def _test_error(code: ErrorCode, utterance_id: str) -> dict:
    return to_json(
        ErrorMessage(code=str(code), message=_TEST_REFUSALS[code], utterance_id=utterance_id)
    )


def _error(code: ErrorCode | str, message: str) -> dict:
    return to_json(ErrorMessage(code=str(code), message=message))


async def _announce_participants(room: Room) -> None:
    await room.broadcast(to_json(ParticipantsMessage(participants=room.participant_infos())))


async def _end_meeting(room: Room, requester: Participant, services: Services) -> None:
    """Mark the room ended, tell everyone, then send each participant a summary in their language."""
    if room.ended or room.room_id == services.settings.demo_room_id:
        return  # the shared demo room is never ended: one click would lock it for everyone
    room.ended = True
    room.touch()
    await room.broadcast(to_json(MeetingEndedMessage()))

    entries = list(room.entries)
    chat = list(room.chat)  # T-60: the summary also reads the chat
    # The stage shows captions only; it has no summary screen.
    participants = [p for p in room.participants.values() if not p.stage]
    summaries = {}
    for language in sorted({p.language for p in participants}):
        try:
            # Gemini or the extractive method can be slow: keep them off the event loop.
            summaries[language] = await asyncio.to_thread(
                summarize_meeting, entries, language, services.settings, chat
            )
        except Exception:
            logger.exception("summary failed for language %s", language)
    if not summaries:
        try:
            await requester.send(_error(ErrorCode.SUMMARY_FAILED, "The summary could not be made."))
        except Exception:  # noqa: BLE001 - the requester may be gone
            logger.debug("summary_failed could not be sent")
        return
    for participant in participants:
        result = summaries.get(participant.language)
        if result is None:
            continue
        try:
            await participant.send(
                to_json(
                    SummaryMessage(
                        language=participant.language,
                        text=result.text,
                        action_items=result.action_items,
                        backend=result.backend,
                        fallback_reason=result.fallback_reason,
                    )
                )
            )
        except Exception:  # noqa: BLE001 - one closed socket must not stop the others
            logger.debug("summary send to %s failed", participant.participant_id)


async def _announce_after_join(room: Room, participant: Participant) -> None:
    """Tell the room about a new arrival: the people list, or for a viewer the audience count."""
    if not participant.viewer:
        await _announce_participants(room)
        return
    # The newcomer sees the current count at once; everyone else gets the throttled update.
    await participant.send(audience_message(room))
    if not participant.stage:
        schedule_audience(room)


async def _announce_after_leave(room: Room, participant: Participant) -> None:
    if not participant.viewer:
        await _announce_participants(room)
    elif not participant.stage and room.participants:
        schedule_audience(room)


class _SpeakingRelay:
    """Per-connection state for T-42: relay only real changes, and throttle repeated starts."""

    def __init__(self) -> None:
        self.active = False
        self.last_start = float("-inf")

    def accept(self, active: bool, now: float) -> bool:
        if active == self.active:
            return False
        if active and now - self.last_start < SPEAKING_MIN_INTERVAL_S:
            return False
        self.active = active
        if active:
            self.last_start = now
        return True


async def _relay_speaking(room: Room, speaker: Participant, active: bool) -> None:
    message = SpeakingStatusMessage(
        participant_id=speaker.participant_id, name=speaker.name, active=active
    )
    # Speakers and the stage see who is talking. The 80 audience phones do not need it: it
    # would be one extra message per start and stop for every phone for nothing.
    skip = {speaker.participant_id} | {
        p.participant_id for p in room.participants.values() if p.viewer and not p.stage
    }
    await room.broadcast(to_json(message), exclude=skip)


async def _handle_join(websocket: WebSocket, services: Services, msg: JoinMessage):
    """Try to join. Returns (room, participant) on success, or None after sending an error."""
    settings = services.settings
    rooms = services.rooms
    try:
        validate_join(msg)
    except ProtocolError as exc:
        await send_json(websocket, _error(exc.code, exc.message))
        return None
    if msg.language not in settings.supported_language_codes:
        await send_json(
            websocket,
            _error(ErrorCode.UNSUPPORTED_LANGUAGE, f"Language '{msg.language}' is not supported."),
        )
        return None

    rooms.cleanup_expired(time.time(), settings.room_ttl_minutes)
    room = rooms.get_or_create(msg.room_id)
    if room.ended and not room.participants:
        # Everyone left the ended meeting: the same room name starts a fresh meeting.
        rooms.delete(msg.room_id)
        room = rooms.get_or_create(msg.room_id)
    if services.demo is not None:
        services.demo.prepare(room)  # the saved demo meeting seats its virtual speakers
    try:
        if room.ended:
            await send_json(
                websocket,
                _error(ErrorCode.MEETING_ENDED, "This meeting has ended. Use a new room name."),
            )
            return None

        async def send(message: dict) -> None:
            await send_json(websocket, message)

        try:
            participant = room.add_participant(
                msg.name,
                msg.language,
                msg.tts,
                send,
                settings.max_participants + (services.demo.seats_taken(room) if services.demo else 0),
                viewer=msg.viewer,
                stage=msg.stage,
                max_viewers=settings.max_viewers,
            )
        except RoomError as exc:
            await send_json(websocket, _error(exc.code, exc.message))
            return None
    finally:
        # A failed join must not leave an empty room behind (no-op after a success).
        rooms.delete_if_empty(msg.room_id)

    # The participant is already in the room. If anything below fails (for example the client
    # vanished right after sending join), the caller never learns about it, so undo the join here.
    try:
        room.touch()
        await send_json(
            websocket,
            to_json(
                JoinedMessage(
                    participant_id=participant.participant_id,
                    room_id=room.room_id,
                    participants=room.participant_infos(),
                    assistant=assistant_mode(settings) != "off" and not participant.viewer,
                    started_at=room.created_at,
                )
            ),
        )
        await _announce_after_join(room, participant)
        # Cameras already on (T-49), right after the people list, oldest first.
        await send_camera_snapshot(room, participant)
        await send_mic_snapshot(room, participant)
        await send_latest_live_summary(room, participant)
        start_chat_history(room, participant, services)  # T-60: the chat so far, in their language
    except BaseException:
        room.remove_participant(participant.participant_id)
        rooms.delete_if_empty(room.room_id)
        raise
    return room, participant


async def websocket_loop(websocket: WebSocket, services: Services) -> None:
    await websocket.accept()
    room: Room | None = None
    participant_id: str | None = None
    me: Participant | None = None
    bad_attempts = 0
    speaking = _SpeakingRelay()
    asks = AskLimiter()
    rtc = RtcLimiter()
    voice_rtc = RtcLimiter()
    mics = MicLimiter()
    chats = ChatLimiter(services.settings.chat_per_minute)
    tasks: set[asyncio.Task] = set()  # keeps utterance tasks referenced until they finish
    test_task: asyncio.Task | None = None  # the pre-join check in flight on this socket
    tests_started = 0
    try:
        while True:
            frame = await websocket.receive()
            if frame["type"] == "websocket.disconnect":
                raise WebSocketDisconnect(frame.get("code", 1000), frame.get("reason"))
            raw = frame.get("text")
            try:
                if raw is None:
                    # Binary frame: the protocol is JSON text only.
                    raise ProtocolError(ErrorCode.BAD_MESSAGE, "Binary frames are not supported.")
                msg = parse_client_message(raw)
            except ProtocolError as exc:
                error = _error(exc.code, exc.message)
                msg = None
            else:
                error = None

            if error is None and isinstance(msg, TestUtteranceMessage):
                # The pre-join check never touches a room. It is limited per socket so one
                # person cannot fill the shared model semaphore for everyone in the room.
                refusal = _test_refusal(
                    joined=room is not None,
                    running=test_task is not None and not test_task.done(),
                    started=tests_started,
                )
                if refusal is not None:
                    await send_json(websocket, _test_error(refusal, msg.utterance_id))
                else:
                    tests_started += 1
                    test_task = _spawn(
                        tasks, process_test_utterance(websocket.send_json, msg, services)
                    )
                continue

            if room is None:
                # Not joined yet: only a valid join (or the test above) gets through.
                if error is None and isinstance(msg, JoinMessage):
                    result = await _handle_join(websocket, services, msg)
                    if result is not None:
                        room, me = result
                        participant_id = me.participant_id
                    continue
                if error is None:
                    error = _error(ErrorCode.NOT_JOINED, "Send a join message first.")
                await send_json(websocket, error)
                bad_attempts += 1
                if bad_attempts >= MAX_BAD_ATTEMPTS:
                    await websocket.close(code=1008)
                    return
                continue

            if error is not None:
                await send_json(websocket, error)
            elif isinstance(msg, JoinMessage):
                await send_json(
                    websocket, _error(ErrorCode.BAD_MESSAGE, "Already joined this room.")
                )
            elif isinstance(msg, LeaveMessage):
                return
            elif isinstance(msg, ReactMessage):
                if me is not None and not room.ended:
                    queue_reaction(room, me, msg.emoji)  # over the rate limit: dropped quietly
            elif (
                me is not None
                and me.viewer
                and isinstance(
                    msg,
                    UtteranceMessage
                    | PartialAudioMessage
                    | EndMeetingMessage
                    | SpeakingMessage
                    | AskMessage
                    | ChatMessage
                    | MicMessage,
                )
            ):
                await send_json(
                    websocket,
                    _error(ErrorCode.BAD_MESSAGE, "Viewers cannot speak, ask or end meetings."),
                )
            elif (
                me is not None
                and me.viewer
                and (isinstance(msg, CameraMessage) or (not me.stage and _is_rtc(msg)))
            ):
                # Audience phones take no part in camera video; the stage only receives it.
                await send_json(
                    websocket, _error(ErrorCode.BAD_MESSAGE, "This screen cannot send video.")
                )
            elif isinstance(msg, CameraMessage):
                speaker = room.participants.get(participant_id)
                if speaker is None:
                    return
                if not room.ended:
                    refusal = await handle_camera(
                        room, speaker, msg.on, services.settings.max_cameras
                    )
                    if refusal is not None:
                        await send_json(websocket, refusal)
            elif _is_rtc(msg):
                sender = room.participants.get(participant_id)
                if sender is None:
                    return
                if not room.ended:
                    await relay_rtc(room, sender, msg, rtc, voice_rtc)
            elif isinstance(msg, PartialAudioMessage):
                speaker = room.participants.get(participant_id)
                if speaker is None:
                    return
                _spawn(tasks, process_partial(room, speaker, msg, services))
            elif isinstance(msg, UtteranceMessage):
                speaker = room.participants.get(participant_id)
                if speaker is None:  # removed after a failed send to this socket
                    return
                speaker.finished_ids.append(msg.utterance_id)  # its partials are stale now
                # Run in the background so this loop keeps reading frames while models work.
                _spawn(tasks, _utterance_then_notes(room, speaker, msg, services))
            elif isinstance(msg, AskMessage):
                asker = room.participants.get(participant_id)
                if asker is None:
                    return
                _spawn(tasks, handle_ask(room, asker, msg, services.settings, asks))
            elif isinstance(msg, ChatMessage):
                sender = room.participants.get(participant_id)
                if sender is None:
                    return
                _spawn(tasks, handle_chat(room, sender, msg.text, services, chats))
            elif isinstance(msg, SpeakingMessage):
                speaker = room.participants.get(participant_id)
                if speaker is None:
                    return
                if not room.ended and speaking.accept(msg.active, time.monotonic()):
                    await _relay_speaking(room, speaker, msg.active)
            elif isinstance(msg, TtsPreferenceMessage):
                # Read-aloud can be switched on or off after joining (the room header button).
                if me is not None and not me.viewer:
                    me.tts = msg.on
            elif isinstance(msg, MicMessage):
                speaker = room.participants.get(participant_id)
                if speaker is None:
                    return
                if not room.ended:
                    await handle_mic(room, speaker, msg.on, mics)
            elif isinstance(msg, EndMeetingMessage):
                speaker = room.participants.get(participant_id)
                if speaker is None:
                    return
                task = asyncio.create_task(_end_meeting(room, speaker, services))
                tasks.add(task)
                task.add_done_callback(_task_done(tasks))
    except WebSocketDisconnect:
        pass
    finally:
        if room is not None and participant_id is not None:
            # Shielded: if the server cancels this task on disconnect, the room must still
            # hear that this person left (and a speaking indicator must still clear).
            await asyncio.shield(_leave_room(room, participant_id, me, speaking, services))


def _is_rtc(msg: object) -> bool:
    return isinstance(msg, RtcOfferMessage | RtcAnswerMessage | RtcIceMessage)


async def _utterance_then_notes(
    room: Room, speaker: Participant, msg: UtteranceMessage, services: Services
) -> None:
    await process_utterance(room, speaker, msg, services)
    # New words in the transcript: the live assistant (T-41) may refresh its notes.
    schedule_live_summary(room, services.settings)


async def _leave_room(
    room: Room,
    participant_id: str,
    me: Participant | None,
    speaking: _SpeakingRelay,
    services: Services,
) -> None:
    speaker = room.participants.get(participant_id)
    if speaking.active and speaker is not None and not room.ended:
        # Someone who leaves mid-sentence must not stay "speaking" on other screens.
        speaking.active = False
        await _relay_speaking(room, speaker, False)
    room.remove_participant(participant_id)
    room.touch()
    if me is not None:
        await _announce_after_leave(room, me)
        # After the people list (older clients and tests expect that first): free the camera
        # slot and tell the others to close their video connection (T-49). The departed person
        # is no longer in the room, so it never receives its own rtc_close.
        await announce_departure(room, me)
    services.rooms.delete_if_empty(room.room_id)


async def _warm_up_models(services: Services) -> None:
    """Load both models and run one tiny call each, so the first utterance is not slow.

    Runs before the server accepts connections. A failure is logged, not fatal: the models
    still load lazily on the first utterance, as before.
    """
    for model in (services.transcriber, services.translator):
        warm_up = getattr(model, "warm_up", None)
        if warm_up is None:
            continue
        start = time.perf_counter()
        try:
            await asyncio.to_thread(warm_up)
        except Exception:
            logger.exception("warm-up of %s failed", type(model).__name__)
        else:
            logger.info("%s ready in %.1f s", type(model).__name__, time.perf_counter() - start)


def create_app(settings: Settings | None = None, services: Services | None = None) -> FastAPI:
    settings = settings or get_settings()
    services = services or build_services(settings)

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        if settings.warm_up_models and not settings.mock_models:
            await _warm_up_models(services)
        yield

    app = FastAPI(title="Meeting Translate", lifespan=lifespan)
    app.state.services = services
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins_list,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["*"],
    )

    @app.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/rooms/{room_id}/transcript")
    def transcript(room_id: str, lang: str | None = None, format: str = "txt") -> Response:
        if lang is None or lang not in settings.supported_language_codes:
            raise HTTPException(status_code=400, detail="lang is missing or not supported")
        if format not in _TRANSCRIPT_TYPES:
            raise HTTPException(status_code=400, detail="format must be txt, srt or vtt")
        room = services.rooms.get(room_id)
        if room is None:
            raise HTTPException(status_code=404, detail="room not found")
        if format == "srt":
            content = render_transcript_srt(room.entries, lang, room.created_at)
        elif format == "vtt":
            content = render_transcript_vtt(room.entries, lang, room.created_at)
        else:
            content = render_transcript_txt(room.entries, lang, chat=room.chat)
        # Room ids are validated on join (A-Z a-z 0-9 _ -), so the file name is plain ASCII.
        filename = f"transcript-{room_id}-{lang}.{format}"
        return Response(
            content=content,
            media_type=_TRANSCRIPT_TYPES[format],
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    @app.get("/rooms/{room_id}/peek")
    def peek(room_id: str) -> dict:
        """Who is in a room, for the ready screen. Names and languages only; creates nothing."""
        if not _ROOM_ID_RE.fullmatch(room_id):
            raise HTTPException(status_code=400, detail="room id is not valid")
        room = services.rooms.get(room_id)
        return {
            "room_id": room_id,
            "exists": room is not None,
            "ended": room.ended if room is not None else False,
            "participants": [
                {"name": p.name, "language": p.language}
                for p in (room.participants.values() if room is not None else [])
                if not p.viewer  # audience phones and the stage are not people in the meeting
            ],
        }

    @app.websocket("/ws")
    async def ws_endpoint(websocket: WebSocket) -> None:
        await websocket_loop(websocket, services)

    return app


app = create_app()
