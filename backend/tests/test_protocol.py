import json

import pytest

from app.protocol import (
    ErrorCode,
    JoinMessage,
    ProtocolError,
    Timings,
    TranslationMessage,
    UtteranceMessage,
    parse_client_message,
    to_json,
    validate_join,
)


def test_parse_join_ok():
    msg = parse_client_message(
        json.dumps({"type": "join", "room_id": "r1", "name": "Ada", "language": "tr"})
    )
    assert isinstance(msg, JoinMessage)
    assert msg.tts is False


def test_parse_utterance_ok():
    raw = json.dumps(
        {
            "type": "utterance",
            "utterance_id": "u1",
            "mime_type": "audio/webm",
            "audio_b64": "AAAA",
            "duration_ms": 1200,
        }
    )
    msg = parse_client_message(raw)
    assert isinstance(msg, UtteranceMessage)
    assert msg.audio_b64 == "AAAA"
    assert msg.duration_ms == 1200


def test_parse_invalid_json_raises_bad_message():
    with pytest.raises(ProtocolError) as exc:
        parse_client_message("not json")
    assert exc.value.code == ErrorCode.BAD_MESSAGE


def test_parse_non_object_raises_bad_message():
    with pytest.raises(ProtocolError) as exc:
        parse_client_message("[1, 2]")
    assert exc.value.code == ErrorCode.BAD_MESSAGE


def test_parse_unknown_type_raises_bad_message():
    with pytest.raises(ProtocolError) as exc:
        parse_client_message(json.dumps({"type": "dance"}))
    assert exc.value.code == ErrorCode.BAD_MESSAGE


def test_parse_missing_field_raises_bad_message():
    with pytest.raises(ProtocolError) as exc:
        parse_client_message(json.dumps({"type": "join", "room_id": "r1", "language": "tr"}))
    assert exc.value.code == ErrorCode.BAD_MESSAGE


def test_validate_join_rejects_bad_room_id():
    msg = JoinMessage(type="join", room_id="has space", name="Ada", language="tr")
    with pytest.raises(ProtocolError) as exc:
        validate_join(msg)
    assert exc.value.code == ErrorCode.INVALID_ROOM_ID


def test_validate_join_rejects_empty_name():
    msg = JoinMessage(type="join", room_id="r1", name="   ", language="tr")
    with pytest.raises(ProtocolError) as exc:
        validate_join(msg)
    assert exc.value.code == ErrorCode.INVALID_NAME


def test_translation_message_serializes_to_design_shape():
    msg = TranslationMessage(
        utterance_id="u1",
        speaker_id="p_1",
        speaker_name="Ada",
        source_language="tr",
        target_language="en",
        source_text="Merhaba",
        text="Hello",
        translated=True,
        ts=1765000000.5,
        timings_ms=Timings(stt=1, translate=2, total=3),
    )
    data = to_json(msg)
    assert set(data) == {
        "type", "utterance_id", "speaker_id", "speaker_name", "source_language",
        "target_language", "source_text", "text", "translated", "ts", "timings_ms",
    }
    assert data["type"] == "translation"
    assert data["timings_ms"] == {"stt": 1, "translate": 2, "total": 3}


def test_error_code_values_are_lowercase_strings():
    assert ErrorCode.NAME_TAKEN == "name_taken"


def test_validate_join_rejects_room_id_with_trailing_newline():
    msg = JoinMessage(type="join", room_id="demo\n", name="Ada", language="tr")
    with pytest.raises(ProtocolError) as exc:
        validate_join(msg)
    assert exc.value.code == ErrorCode.INVALID_ROOM_ID


def test_parse_test_utterance_ok():
    msg = parse_client_message(
        json.dumps(
            {
                "type": "test_utterance",
                "utterance_id": "t1",
                "mime_type": "audio/webm",
                "audio_b64": "AAAA",
                "duration_ms": 900,
                "language": "tr",
                "target_languages": ["en"],
            }
        )
    )
    assert msg.type == "test_utterance"
    assert msg.language == "tr"
    assert msg.target_languages == ["en"]


def test_parse_test_utterance_needs_a_language():
    with pytest.raises(ProtocolError) as exc:
        parse_client_message(
            json.dumps(
                {
                    "type": "test_utterance",
                    "utterance_id": "t1",
                    "mime_type": "audio/webm",
                    "audio_b64": "AAAA",
                    "duration_ms": 900,
                }
            )
        )
    assert exc.value.code == ErrorCode.BAD_MESSAGE


def test_parse_speaking_ok():
    from app.protocol import SpeakingMessage

    msg = parse_client_message(json.dumps({"type": "speaking", "active": True}))
    assert isinstance(msg, SpeakingMessage)
    assert msg.active is True


def test_speaking_status_serialises():
    from app.protocol import SpeakingStatusMessage

    assert to_json(SpeakingStatusMessage(participant_id="p_1", name="Ayse", active=False)) == {
        "type": "speaking",
        "participant_id": "p_1",
        "name": "Ayse",
        "active": False,
    }
