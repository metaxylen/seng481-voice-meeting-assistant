import pytest

from app.config import get_settings
from app.stt import (
    AudioDecodeError,
    FasterWhisperTranscriber,
    MockTranscriber,
    get_transcriber,
)


def test_mock_transcriber_returns_text():
    result = MockTranscriber().transcribe(b"abc", "audio/webm", "tr")
    assert result.text == "mock transcript"
    assert result.language == "tr"
    assert result.duration_s == 1.0


def test_mock_transcriber_silence_returns_empty_text():
    assert MockTranscriber().transcribe(b"silence", "audio/webm", "tr").text == ""


def test_mock_transcriber_empty_audio_raises():
    with pytest.raises(AudioDecodeError):
        MockTranscriber().transcribe(b"", "audio/webm", "tr")


def test_get_transcriber_mock_when_mock_models():
    assert isinstance(get_transcriber(get_settings()), MockTranscriber)


def test_get_transcriber_real_when_configured(monkeypatch):
    monkeypatch.setenv("MOCK_MODELS", "0")
    monkeypatch.setenv("WHISPER_BACKEND", "faster-whisper")
    get_settings.cache_clear()
    transcriber = get_transcriber(get_settings())
    assert isinstance(transcriber, FasterWhisperTranscriber)
    assert transcriber._model is None
