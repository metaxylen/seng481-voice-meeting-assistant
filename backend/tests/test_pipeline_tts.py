import base64

from app.rooms import Room
from app.tts import MockSynthesizer, TtsError
from tests.test_pipeline import make_msg, make_services, run


def add(room: Room, name: str, language: str, tts: bool = False):
    """Add a participant whose send appends to a list; returns (participant, list)."""
    received: list[dict] = []

    async def send(message: dict) -> None:
        received.append(message)

    return room.add_participant(name, language, tts, send, 10), received


def services_with(synthesizer):
    services = make_services()
    services.synthesizer = synthesizer
    return services


class BoomSynthesizer:
    def synthesize(self, text, language, voice_id=None):
        raise TtsError("quota exceeded")


def types(messages):
    return [m["type"] for m in messages]


def test_tts_audio_sent_only_to_opted_in_participant():
    room = Room("demo")
    speaker, speaker_msgs = add(room, "Ayse", "tr")
    _, listener_msgs = add(room, "Bob", "en", tts=True)
    _, quiet_msgs = add(room, "Carl", "en")
    run(room, speaker, make_msg(), services_with(MockSynthesizer()))

    audio = [m for m in listener_msgs if m["type"] == "tts_audio"]
    assert len(audio) == 1
    assert audio[0]["utterance_id"] == "u1"
    assert audio[0]["mime_type"] == "audio/mpeg"
    assert base64.b64decode(audio[0]["audio_b64"]) == b"MOCKMP3:[en] mock transcript"
    assert types(quiet_msgs) == ["translation"]
    assert types(speaker_msgs) == ["transcript"]  # never the speaker's own words


def test_no_tts_when_synthesizer_is_none():
    room = Room("demo")
    speaker, _ = add(room, "Ayse", "tr")
    _, listener_msgs = add(room, "Bob", "en", tts=True)
    run(room, speaker, make_msg(), services_with(None))
    assert types(listener_msgs) == ["translation"]


def test_tts_failure_does_not_remove_subtitles():
    room = Room("demo")
    speaker, speaker_msgs = add(room, "Ayse", "tr")
    _, listener_msgs = add(room, "Bob", "en", tts=True)
    run(room, speaker, make_msg(), services_with(BoomSynthesizer()))
    assert types(listener_msgs) == ["translation"]
    assert listener_msgs[0]["text"] == "[en] mock transcript"
    assert "error" not in types(speaker_msgs)  # TTS failures send no error message


def test_translation_sent_before_tts_audio():
    room = Room("demo")
    speaker, _ = add(room, "Ayse", "tr")
    _, listener_msgs = add(room, "Bob", "en", tts=True)
    run(room, speaker, make_msg(), services_with(MockSynthesizer()))
    assert types(listener_msgs) == ["translation", "tts_audio"]


def test_no_tts_for_untranslated_same_language_peer():
    room = Room("demo")
    speaker, _ = add(room, "Ayse", "tr")
    _, peer_msgs = add(room, "Can", "tr", tts=True)
    run(room, speaker, make_msg(), services_with(MockSynthesizer()))
    assert types(peer_msgs) == ["translation"]
    assert peer_msgs[0]["translated"] is False


def test_each_speaker_gets_their_own_voice():
    room = Room("demo")
    ayse, _ = add(room, "Ayse", "tr")
    _, bob_msgs = add(room, "Bob", "en", tts=True)
    cem, _ = add(room, "Cem", "tr")
    synth = MockSynthesizer()
    services = services_with(synth)
    voices = services.settings.dub_voice_list

    run(room, ayse, make_msg(utterance_id="u1"), services)
    run(room, cem, make_msg(utterance_id="u2"), services)
    run(room, ayse, make_msg(utterance_id="u3"), services)

    # Ayse joined first and Cem third: voices 0 and 2, and Ayse keeps hers.
    assert synth.voices == [voices[0], voices[2], voices[0]]
    audio = [m for m in bob_msgs if m["type"] == "tts_audio"]
    assert [(m["speaker_id"], m["voice"]) for m in audio] == [
        (ayse.participant_id, 0),
        (cem.participant_id, 2),
        (ayse.participant_id, 0),
    ]
