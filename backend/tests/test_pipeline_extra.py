
from app.rooms import Room
from tests.test_pipeline import add, make_msg, make_services, run


def test_invalid_base64_sends_audio_empty_error():
    room = Room("demo")
    speaker, speaker_msgs = add(room, "Ayse", "tr")
    msg = make_msg()
    msg.audio_b64 = "!!! not base64 !!!"
    run(room, speaker, msg, make_services())
    assert speaker_msgs[0]["code"] == "audio_empty"


def test_too_long_duration_sends_audio_too_large():
    room = Room("demo")
    speaker, speaker_msgs = add(room, "Ayse", "tr")
    run(room, speaker, make_msg(duration_ms=31_000), make_services(max_utterance_seconds=30))
    assert speaker_msgs[0]["code"] == "audio_too_large"


def test_speaker_who_left_does_not_raise():
    room = Room("demo")
    speaker, _ = add(room, "Ayse", "tr")

    async def broken_send(message: dict) -> None:
        raise ConnectionError("gone")

    speaker.send = broken_send
    _, other_msgs = add(room, "Bob", "en")
    run(room, speaker, make_msg(), make_services())
    assert [m["type"] for m in other_msgs] == ["translation"]


