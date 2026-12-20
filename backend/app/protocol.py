"""WebSocket message models. Field names follow docs/DESIGN.md section 6 exactly."""

import json
import re
from enum import StrEnum
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StrictBool, TypeAdapter, ValidationError, field_validator

# Camera signaling (T-49): one SDP is a few KB, one ICE candidate a few hundred bytes.
MAX_SDP_CHARS = 16_384
MAX_CANDIDATE_BYTES = 4_096

# The fixed reaction set (T-44). The same list lives in frontend/lib/reactions.ts.
REACTION_EMOJIS: tuple[str, ...] = ("👏", "😂", "😮", "❤️", "🔥")


class ErrorCode(StrEnum):
    BAD_MESSAGE = "bad_message"
    NOT_JOINED = "not_joined"
    INVALID_ROOM_ID = "invalid_room_id"
    INVALID_NAME = "invalid_name"
    NAME_TAKEN = "name_taken"
    UNSUPPORTED_LANGUAGE = "unsupported_language"
    ROOM_FULL = "room_full"
    ROOM_FULL_VIEWERS = "room_full_viewers"
    AUDIO_TOO_LARGE = "audio_too_large"
    AUDIO_EMPTY = "audio_empty"
    NO_SPEECH = "no_speech"
    STT_FAILED = "stt_failed"
    TRANSLATION_FAILED = "translation_failed"
    MEETING_ENDED = "meeting_ended"
    SUMMARY_FAILED = "summary_failed"
    TEST_BUSY = "test_busy"
    TEST_LIMIT = "test_limit"
    TEST_AFTER_JOIN = "test_after_join"
    CAMERA_LIMIT = "camera_limit"
    CHAT_LIMIT = "chat_limit"


class ProtocolError(Exception):
    def __init__(self, code: ErrorCode, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


# --- Client to server ---


class JoinMessage(BaseModel):
    type: Literal["join"]
    room_id: str
    name: str
    language: str
    tts: bool = False
    # An audience viewer reads captions in `language`: no microphone, not a speaker, not
    # listed in `participants`, not limited by MAX_PARTICIPANTS, counted in `audience`.
    viewer: bool = False
    # The projector page: a viewer that gets every language the room uses and is not counted.
    stage: bool = False


class UtteranceMessage(BaseModel):
    type: Literal["utterance"]
    utterance_id: str
    mime_type: str
    audio_b64: str
    duration_ms: int


class PartialAudioMessage(BaseModel):
    """The audio of the utterance recorded so far, for a live partial caption (never stored)."""

    type: Literal["partial_audio"]
    utterance_id: str = Field(min_length=1, max_length=64)
    mime_type: str = Field(min_length=1, max_length=100)
    audio_b64: str
    duration_ms: int = Field(ge=0)


class TestUtteranceMessage(BaseModel):
    """The pre-join check: a sentence run through the real pipeline, answered to the sender only."""

    __test__ = False  # pytest: the name starts with "Test" but this is not a test class

    type: Literal["test_utterance"]
    utterance_id: str
    mime_type: str
    audio_b64: str
    duration_ms: int
    language: str
    target_languages: list[str] = Field(default_factory=list, max_length=4)


class EndMeetingMessage(BaseModel):
    type: Literal["end_meeting"]


class LeaveMessage(BaseModel):
    type: Literal["leave"]


class ReactMessage(BaseModel):
    type: Literal["react"]
    emoji: str

    @field_validator("emoji")
    @classmethod
    def _known_emoji(cls, value: str) -> str:
        if value not in REACTION_EMOJIS:
            raise ValueError("unknown emoji")
        return value


class SpeakingMessage(BaseModel):
    """The sender's microphone heard speech start (active) or stop (T-42)."""

    type: Literal["speaking"]
    active: StrictBool


class AskMessage(BaseModel):
    """Ask the meeting (T-41): a question answered from what was said so far."""

    type: Literal["ask"]
    question_id: str = Field(min_length=1, max_length=64)
    question: str = Field(min_length=1, max_length=300)

    @field_validator("question")
    @classmethod
    def _not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("question is empty")
        return value


MAX_CHAT_CHARS = 500
# Control characters except the line break (Shift+Enter), plus line/paragraph separators and the
# bidi overrides and isolates, which could make a message read differently from what was typed.
_UNSAFE_CHAT_CHAR_RE = re.compile("[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]")


class ChatMessage(BaseModel):
    """A text chat message (T-60), typed in the sender's own language."""

    type: Literal["chat"]
    text: str = Field(max_length=4 * MAX_CHAT_CHARS)

    @field_validator("text")
    @classmethod
    def _valid_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("chat text is empty")
        if len(value) > MAX_CHAT_CHARS:
            raise ValueError("chat text is too long")
        if _UNSAFE_CHAT_CHAR_RE.search(value):
            raise ValueError("chat text contains control characters")
        return value


class CameraMessage(BaseModel):
    """My camera started (on) or stopped (T-49). Only the state: video goes peer to peer."""

    type: Literal["camera"]
    on: StrictBool


class MicMessage(BaseModel):
    """My microphone is on (hands-free listening) or off. Only the state, never audio."""

    type: Literal["mic"]
    on: StrictBool


class TtsPreferenceMessage(BaseModel):
    """Read-aloud on or off for me from now on (the join form's choice, changed mid-meeting)."""

    type: Literal["tts"]
    on: StrictBool


_PeerId = Annotated[str, Field(min_length=1, max_length=40)]
_Sdp = Annotated[str, Field(min_length=1, max_length=MAX_SDP_CHARS)]


# "voice" marks the live-voice connection between speakers; the server only relays it.
RtcChannel = Literal["video", "voice"]


class RtcOfferMessage(BaseModel):
    type: Literal["rtc_offer"]
    to: _PeerId
    sdp: _Sdp
    channel: RtcChannel = "video"


class RtcAnswerMessage(BaseModel):
    type: Literal["rtc_answer"]
    to: _PeerId
    sdp: _Sdp
    channel: RtcChannel = "video"


class RtcIceMessage(BaseModel):
    type: Literal["rtc_ice"]
    to: _PeerId
    candidate: dict
    channel: RtcChannel = "video"

    @field_validator("candidate")
    @classmethod
    def _small(cls, value: dict) -> dict:
        # Measured as compact JSON, the way the browser sends it.
        if len(json.dumps(value, separators=(",", ":")).encode()) > MAX_CANDIDATE_BYTES:
            raise ValueError("candidate is too large")
        return value


RtcMessage = RtcOfferMessage | RtcAnswerMessage | RtcIceMessage

ClientMessage = (
    JoinMessage
    | UtteranceMessage
    | PartialAudioMessage
    | TestUtteranceMessage
    | EndMeetingMessage
    | LeaveMessage
    | SpeakingMessage
    | ReactMessage
    | AskMessage
    | ChatMessage
    | CameraMessage
    | MicMessage
    | TtsPreferenceMessage
    | RtcOfferMessage
    | RtcAnswerMessage
    | RtcIceMessage
)

_client_adapter: TypeAdapter[ClientMessage] = TypeAdapter(
    Annotated[ClientMessage, Field(discriminator="type")]
)


# --- Server to client ---


class ParticipantInfo(BaseModel):
    participant_id: str
    name: str
    language: str


class JoinedMessage(BaseModel):
    type: Literal["joined"] = "joined"
    participant_id: str
    room_id: str
    participants: list[ParticipantInfo]
    # Whether the live AI assistant (T-41) runs in this room. False: the panel explains why.
    assistant: bool = False
    # When the room was created (Unix seconds): the meeting clock counts from here (T-48).
    started_at: float = 0.0


class ParticipantsMessage(BaseModel):
    type: Literal["participants"] = "participants"
    participants: list[ParticipantInfo]


class TranscriptMessage(BaseModel):
    type: Literal["transcript"] = "transcript"
    utterance_id: str
    speaker_id: str
    speaker_name: str
    language: str
    text: str
    ts: float


class CaptionPartialMessage(BaseModel):
    """What a speaker has said so far, in their own language. Replaced by the final caption."""

    type: Literal["caption_partial"] = "caption_partial"
    participant_id: str
    name: str
    language: str
    utterance_id: str
    text: str


class Timings(BaseModel):
    stt: int
    translate: int
    total: int


class TranslationMessage(BaseModel):
    type: Literal["translation"] = "translation"
    utterance_id: str
    speaker_id: str
    speaker_name: str
    source_language: str
    target_language: str
    source_text: str
    text: str
    translated: bool
    ts: float
    timings_ms: Timings


class TestResultMessage(BaseModel):
    """Answer to `test_utterance`: what was heard and how it reads in each requested language."""

    __test__ = False

    type: Literal["test_result"] = "test_result"
    utterance_id: str
    language: str
    text: str
    translations: dict[str, str]
    timings_ms: Timings


class TtsAudioMessage(BaseModel):
    type: Literal["tts_audio"] = "tts_audio"
    utterance_id: str
    mime_type: str = "audio/mpeg"
    audio_b64: str
    # Dubbing (T-45): whose words these are and which of the dubbing voices reads them.
    speaker_id: str | None = None
    voice: int | None = None


class SummaryMessage(BaseModel):
    type: Literal["summary"] = "summary"
    language: str
    text: str
    action_items: list[str]
    backend: Literal["gemini", "extractive"]
    fallback_reason: Literal["ai_off", "ai_failed"] | None = None


class ActionItem(BaseModel):
    owner: str | None = None
    task: str
    due: str | None = None


class LiveSummaryMessage(BaseModel):
    """The live assistant's notes so far (T-41), in one participant's language."""

    type: Literal["live_summary"] = "live_summary"
    language: str
    text: str
    decisions: list[str]
    action_items: list[ActionItem]
    ts: float


class AnswerMessage(BaseModel):
    """Answer to `ask`, in the asker's language, sent to the asker only (T-41)."""

    type: Literal["answer"] = "answer"
    question_id: str
    language: str
    text: str


class AudienceMessage(BaseModel):
    type: Literal["audience"] = "audience"
    total: int
    by_language: dict[str, int]


class ReactionMessage(BaseModel):
    type: Literal["reaction"] = "reaction"
    counts: dict[str, int]


class SpeakingStatusMessage(BaseModel):
    """Relayed to everyone else in the room so they see who is talking before the caption."""

    type: Literal["speaking"] = "speaking"
    participant_id: str
    name: str
    active: bool


class CameraStatusMessage(BaseModel):
    """Someone's camera went on or off (T-49). Never sent to audience phones."""

    type: Literal["camera"] = "camera"
    participant_id: str
    on: bool


class MicStatusMessage(BaseModel):
    """Someone's microphone went on or off. Never sent to audience phones or back to the sender."""

    type: Literal["mic"] = "mic"
    participant_id: str
    on: bool


# The relayed signaling messages carry `from` (a Python keyword): the field is `from_id` and
# `to_json` writes it under its alias.
class RtcOfferRelay(BaseModel):
    type: Literal["rtc_offer"] = "rtc_offer"
    from_id: str = Field(serialization_alias="from")
    sdp: str


class RtcAnswerRelay(BaseModel):
    type: Literal["rtc_answer"] = "rtc_answer"
    from_id: str = Field(serialization_alias="from")
    sdp: str


class RtcIceRelay(BaseModel):
    type: Literal["rtc_ice"] = "rtc_ice"
    from_id: str = Field(serialization_alias="from")
    candidate: dict


class RtcCloseMessage(BaseModel):
    """A speaker or the stage left: close the video connection with this id (T-49)."""

    type: Literal["rtc_close"] = "rtc_close"
    participant_id: str


class ChatRelayMessage(BaseModel):
    """One chat message for one reader (T-60): `text` is in the reader's language."""

    type: Literal["chat"] = "chat"
    id: str
    participant_id: str
    name: str
    source_language: str
    original: str
    text: str
    target_language: str
    translated: bool
    ts: float


class MeetingEndedMessage(BaseModel):
    type: Literal["meeting_ended"] = "meeting_ended"


class ErrorMessage(BaseModel):
    type: Literal["error"] = "error"
    code: str
    message: str
    utterance_id: str | None = None


# --- Helpers ---

_ROOM_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,40}$")


def parse_client_message(raw: str) -> ClientMessage:
    try:
        data = json.loads(raw)
    except (json.JSONDecodeError, TypeError) as exc:
        raise ProtocolError(ErrorCode.BAD_MESSAGE, "Message is not valid JSON") from exc
    if not isinstance(data, dict):
        raise ProtocolError(ErrorCode.BAD_MESSAGE, "Message must be a JSON object")
    try:
        return _client_adapter.validate_python(data)
    except ValidationError as exc:
        raise ProtocolError(
            ErrorCode.BAD_MESSAGE, f"Invalid message: {exc.error_count()} error(s)"
        ) from exc


# Control characters (Cc), line and paragraph separators (Zl, Zp) and the bidi override and
# isolate controls. Everything else is allowed on purpose: NBSP, ZWJ (emoji sequences), ZWNJ
# (Persian and Arabic names), U+3000 and RLM are part of real names.
_UNSAFE_NAME_CHAR_RE = re.compile("[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]")


def validate_join(msg: JoinMessage) -> None:
    if not _ROOM_ID_RE.fullmatch(msg.room_id):
        raise ProtocolError(ErrorCode.INVALID_ROOM_ID, "room_id must be 1-40 of A-Z a-z 0-9 _ -")
    if not 1 <= len(msg.name.strip()) <= 30:
        raise ProtocolError(ErrorCode.INVALID_NAME, "name must be 1-30 characters")
    # A line break or other control character in a name would forge lines in the transcript.
    if _UNSAFE_NAME_CHAR_RE.search(msg.name):
        raise ProtocolError(ErrorCode.INVALID_NAME, "name must not contain control characters")


def to_json(message: BaseModel) -> dict:
    # by_alias: only the rtc relays have an alias (`from`); every other model is unchanged.
    return message.model_dump(mode="json", by_alias=True)
