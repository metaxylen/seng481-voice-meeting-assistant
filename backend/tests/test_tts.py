import sys
import types

import pytest

from app.config import Settings, get_settings
from app.tts import ElevenLabsSynthesizer, MockSynthesizer, TtsError, get_synthesizer


class FakeTextToSpeech:
    def __init__(self, result=None, error=None):
        self.result = result if result is not None else [b"a", b"b"]
        self.error = error
        self.calls = []

    def convert(self, **kwargs):
        self.calls.append(kwargs)
        if self.error is not None:
            raise self.error
        return iter(self.result)


@pytest.fixture
def fake_elevenlabs(monkeypatch):
    """Replace the elevenlabs package with a fake client, so no test makes a network call."""
    tts = FakeTextToSpeech()
    clients = []

    class FakeElevenLabs:
        def __init__(self, api_key):
            self.api_key = api_key
            self.text_to_speech = tts
            clients.append(self)

    client_module = types.ModuleType("elevenlabs.client")
    client_module.ElevenLabs = FakeElevenLabs
    monkeypatch.setitem(sys.modules, "elevenlabs", types.ModuleType("elevenlabs"))
    monkeypatch.setitem(sys.modules, "elevenlabs.client", client_module)
    return types.SimpleNamespace(tts=tts, clients=clients)


def test_mock_synthesizer_returns_bytes():
    assert MockSynthesizer().synthesize("hello", "en") == b"MOCKMP3:hello"


def test_get_synthesizer_off_returns_none():
    assert get_synthesizer(get_settings()) is None


def test_get_synthesizer_mock_backend(monkeypatch):
    monkeypatch.setenv("TTS_BACKEND", "mock")
    get_settings.cache_clear()
    assert isinstance(get_synthesizer(get_settings()), MockSynthesizer)


def test_get_synthesizer_elevenlabs_without_key_returns_none():
    settings = Settings(_env_file=None, mock_models=False, tts_backend="elevenlabs")
    assert get_synthesizer(settings) is None


def test_elevenlabs_synthesizer_joins_chunks(fake_elevenlabs):
    synth = ElevenLabsSynthesizer("test-key", "voice-1", "model-1")
    assert synth.synthesize("merhaba", "tr") == b"ab"
    [call] = fake_elevenlabs.tts.calls
    assert call["output_format"] == "mp3_44100_128"
    assert call["voice_id"] == "voice-1"
    assert call["model_id"] == "model-1"
    assert call["text"] == "merhaba"
    assert fake_elevenlabs.clients[0].api_key == "test-key"


def test_elevenlabs_synthesizer_wraps_errors(fake_elevenlabs):
    fake_elevenlabs.tts.error = RuntimeError("quota exceeded")
    synth = ElevenLabsSynthesizer("test-key", "voice-1", "model-1")
    with pytest.raises(TtsError):
        synth.synthesize("hello", "en")


def test_empty_text_makes_no_request(fake_elevenlabs):
    synth = ElevenLabsSynthesizer("test-key", "voice-1", "model-1")
    assert synth.synthesize("", "en") == b""
    assert synth.synthesize("   ", "en") == b""
    assert fake_elevenlabs.tts.calls == []


def test_voice_for_speaker_follows_join_order_and_wraps():
    from app.tts import voice_for_speaker

    voices = ["a", "b", "c"]
    assert voice_for_speaker("p_1", voices) == "a"
    assert voice_for_speaker("p_3", voices) == "c"
    assert voice_for_speaker("p_4", voices) == "a"
    assert voice_for_speaker("p_2", voices) == voice_for_speaker("p_2", voices)
    assert voice_for_speaker("p_1", []) is None
    assert voice_for_speaker("guest", voices) in voices


def test_dub_voice_list_falls_back_to_the_single_voice():
    s = Settings(_env_file=None, ELEVENLABS_DUB_VOICE_IDS="", ELEVENLABS_VOICE_ID="solo")
    assert s.dub_voice_list == ["solo"]
    s = Settings(_env_file=None, ELEVENLABS_DUB_VOICE_IDS=" x, y ,")
    assert s.dub_voice_list == ["x", "y"]
    assert len(Settings(_env_file=None).dub_voice_list) == 4


def test_elevenlabs_synthesizer_uses_the_requested_voice(fake_elevenlabs):
    synth = ElevenLabsSynthesizer("key", "default-voice", "model")
    synth.synthesize("hi", "en", "other-voice")
    synth.synthesize("hi", "en")
    assert [c["voice_id"] for c in fake_elevenlabs.tts.calls] == ["other-voice", "default-voice"]
