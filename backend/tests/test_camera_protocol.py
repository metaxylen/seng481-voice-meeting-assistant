"""T-49: the camera and WebRTC signaling message models."""

import json

import pytest

from app.protocol import (
    MAX_CANDIDATE_BYTES,
    MAX_SDP_CHARS,
    CameraMessage,
    ErrorCode,
    ParticipantsMessage,
    ProtocolError,
    RtcAnswerMessage,
    RtcAnswerRelay,
    RtcCloseMessage,
    RtcIceMessage,
    RtcIceRelay,
    RtcOfferMessage,
    RtcOfferRelay,
    TranslationMessage,
    parse_client_message,
    to_json,
)


def parse(data: dict):
    return parse_client_message(json.dumps(data))


def test_camera_message_parses():
    assert parse({"type": "camera", "on": True}) == CameraMessage(type="camera", on=True)
    assert parse({"type": "camera", "on": False}).on is False


@pytest.mark.parametrize("value", ["true", 1, None])
def test_camera_on_must_be_a_real_boolean(value):
    with pytest.raises(ProtocolError) as exc:
        parse({"type": "camera", "on": value})
    assert exc.value.code == ErrorCode.BAD_MESSAGE


def test_rtc_offer_and_answer_parse_with_to_and_sdp():
    offer = parse({"type": "rtc_offer", "to": "p_2", "sdp": "v=0"})
    answer = parse({"type": "rtc_answer", "to": "p_1", "sdp": "v=0 answer"})
    assert isinstance(offer, RtcOfferMessage) and offer.to == "p_2" and offer.sdp == "v=0"
    assert isinstance(answer, RtcAnswerMessage) and answer.to == "p_1"


def test_rtc_message_needs_to():
    for kind in ("rtc_offer", "rtc_answer"):
        with pytest.raises(ProtocolError):
            parse({"type": kind, "sdp": "v=0"})
    with pytest.raises(ProtocolError):
        parse({"type": "rtc_ice", "candidate": {}})
    with pytest.raises(ProtocolError):
        parse({"type": "rtc_offer", "to": "", "sdp": "v=0"})


def test_rtc_to_longer_than_40_is_rejected():
    assert parse({"type": "rtc_offer", "to": "p" * 40, "sdp": "v=0"}).to == "p" * 40
    with pytest.raises(ProtocolError):
        parse({"type": "rtc_offer", "to": "p" * 41, "sdp": "v=0"})


def test_sdp_empty_is_rejected():
    with pytest.raises(ProtocolError):
        parse({"type": "rtc_answer", "to": "p_1", "sdp": ""})


def test_sdp_over_16384_is_rejected():
    with pytest.raises(ProtocolError):
        parse({"type": "rtc_offer", "to": "p_1", "sdp": "x" * (MAX_SDP_CHARS + 1)})


def test_sdp_of_exactly_16384_is_accepted():
    assert MAX_SDP_CHARS == 16_384
    assert len(parse({"type": "rtc_offer", "to": "p_1", "sdp": "x" * MAX_SDP_CHARS}).sdp) == 16_384


def test_ice_candidate_must_be_an_object():
    for candidate in ("x", ["candidate"], 3, None):
        with pytest.raises(ProtocolError):
            parse({"type": "rtc_ice", "to": "p_1", "candidate": candidate})
    msg = parse({"type": "rtc_ice", "to": "p_1", "candidate": {"candidate": "c", "sdpMid": "0"}})
    assert isinstance(msg, RtcIceMessage) and msg.candidate == {"candidate": "c", "sdpMid": "0"}


def test_ice_candidate_over_4096_bytes_is_rejected():
    assert MAX_CANDIDATE_BYTES == 4_096
    # Measured as compact JSON, like the browser sends it: {"candidate":"..."} is 16 bytes + value.
    fits = {"candidate": "x" * (MAX_CANDIDATE_BYTES - 16)}
    assert len(json.dumps(fits, separators=(",", ":")).encode()) == MAX_CANDIDATE_BYTES
    parse({"type": "rtc_ice", "to": "p_1", "candidate": fits})
    with pytest.raises(ProtocolError):
        parse(
            {"type": "rtc_ice", "to": "p_1", "candidate": {"candidate": "x" * MAX_CANDIDATE_BYTES}}
        )


def test_relay_models_serialise_the_from_key():
    offer = to_json(RtcOfferRelay(from_id="p_1", sdp="v=0"))
    assert offer == {"type": "rtc_offer", "from": "p_1", "sdp": "v=0"}
    assert to_json(RtcAnswerRelay(from_id="p_2", sdp="a")) == {
        "type": "rtc_answer",
        "from": "p_2",
        "sdp": "a",
    }
    ice = to_json(RtcIceRelay(from_id="p_3", candidate={"candidate": "c"}))
    assert ice == {"type": "rtc_ice", "from": "p_3", "candidate": {"candidate": "c"}}
    assert "from_id" not in offer
    assert to_json(RtcCloseMessage(participant_id="p_4")) == {
        "type": "rtc_close",
        "participant_id": "p_4",
    }


def test_to_json_keeps_other_models_unchanged():
    assert to_json(ParticipantsMessage(participants=[])) == {
        "type": "participants",
        "participants": [],
    }
    msg = TranslationMessage(
        utterance_id="u",
        speaker_id="p_1",
        speaker_name="A",
        source_language="tr",
        target_language="en",
        source_text="Merhaba",
        text="Hello",
        translated=True,
        ts=1.0,
        timings_ms={"stt": 1, "translate": 2, "total": 3},
    )
    assert set(to_json(msg)) == {
        "type",
        "utterance_id",
        "speaker_id",
        "speaker_name",
        "source_language",
        "target_language",
        "source_text",
        "text",
        "translated",
        "ts",
        "timings_ms",
    }


def test_camera_limit_is_an_error_code():
    assert ErrorCode.CAMERA_LIMIT == "camera_limit"
