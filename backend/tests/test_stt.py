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


class _FakeSegment:
    def __init__(self, text):
        self.text = text


class _FakeInfo:
    duration = 1.0


def test_faster_whisper_decode_error_becomes_audio_decode_error():
    class FakeModel:
        def transcribe(self, *args, **kwargs):
            raise ValueError("cannot decode")

    transcriber = FasterWhisperTranscriber("tiny", "cpu", "int8")
    transcriber._model = FakeModel()
    with pytest.raises(AudioDecodeError):
        transcriber.transcribe(b"x", "audio/webm", "en")


def test_faster_whisper_model_crash_is_not_a_decode_error():
    def crashing_segments():
        yield _FakeSegment("partial")
        raise RuntimeError("model crashed")

    class FakeModel:
        def transcribe(self, *args, **kwargs):
            return crashing_segments(), _FakeInfo()

    transcriber = FasterWhisperTranscriber("tiny", "cpu", "int8")
    transcriber._model = FakeModel()
    with pytest.raises(RuntimeError):
        transcriber.transcribe(b"x", "audio/webm", "en")


# --- Gemini-first finals (measured: Whisper small is about 50% wrong on Turkish speech) ---

from app.config import Settings
from app.stt import (
    GeminiFirstTranscriber,
    GeminiTranscriber,
    TranscriptResult,
)


def _gemini_settings(**kw) -> Settings:
    kw.setdefault("mock_models", False)
    return Settings(gemini_api_key="k", _env_file=None, **kw)


def _reply(text: str) -> dict:
    return {"candidates": [{"content": {"parts": [{"text": text}]}}]}


class _Post:
    def __init__(self, text="Merhaba dünya.", error: Exception | None = None) -> None:
        self.text, self.error, self.calls = text, error, []

    def __call__(self, url, api_key, body, timeout):
        self.calls.append((url, api_key, body, timeout))
        if self.error:
            raise self.error
        return _reply(self.text)


class _Whisper:
    def __init__(self) -> None:
        self.partials, self.finals = 0, 0

    def warm_up(self) -> None:
        pass

    def transcribe(self, audio, mime_type, language):
        self.partials += 1
        return TranscriptResult("whisper partial", language, 1.0)

    def transcribe_final(self, audio, mime_type, language):
        self.finals += 1
        return TranscriptResult("whisper final", language, 1.0)


def test_gemini_transcriber_sends_audio_and_language_hint():
    post = _Post()
    result = GeminiTranscriber(_gemini_settings(), post=post).transcribe(
        b"abc", "audio/webm;codecs=opus", "tr"
    )
    assert result.text == "Merhaba dünya." and result.language == "tr"
    url, key, body, timeout = post.calls[0]
    assert "gemini-transcribe-1" in url and key == "k" and timeout == 4.0
    parts = body["contents"][0]["parts"]
    assert "Turkish" in parts[0]["text"]
    assert parts[1]["inline_data"]["mime_type"] == "audio/webm"
    assert "thinkingConfig" not in body["generationConfig"]  # transcribe models reject it


def test_gemini_general_model_turns_thinking_off():
    post = _Post()
    settings = _gemini_settings(gemini_stt_model="gemini-3.1-flash-lite")
    GeminiTranscriber(settings, post=post).transcribe(b"abc", "audio/webm", "en")
    assert post.calls[0][2]["generationConfig"]["thinkingConfig"] == {"thinkingBudget": 0}


def test_gemini_transcriber_empty_reply_is_no_speech():
    result = GeminiTranscriber(_gemini_settings(), post=_Post("  ")).transcribe(b"a", "audio/webm", "en")
    assert result.text == ""


def test_gemini_transcriber_empty_audio_raises():
    with pytest.raises(AudioDecodeError):
        GeminiTranscriber(_gemini_settings(), post=_Post()).transcribe(b"", "audio/webm", "en")


def test_finals_use_gemini_and_partials_use_whisper():
    whisper = _Whisper()
    t = GeminiFirstTranscriber(GeminiTranscriber(_gemini_settings(), post=_Post()), whisper, 15)
    assert t.transcribe_final(b"a", "audio/webm", "tr").text == "Merhaba dünya."
    assert t.transcribe(b"a", "audio/webm", "tr").text == "whisper partial"
    assert (whisper.finals, whisper.partials) == (0, 1)


def test_gemini_failure_falls_back_to_whisper_and_pauses_gemini():
    whisper, post, now = _Whisper(), _Post(error=TimeoutError("slow")), [100.0]
    t = GeminiFirstTranscriber(
        GeminiTranscriber(_gemini_settings(), post=post), whisper, 15, clock=lambda: now[0]
    )
    assert t.transcribe_final(b"a", "audio/webm", "tr").text == "whisper final"
    assert t.transcribe_final(b"a", "audio/webm", "tr").text == "whisper final"
    assert len(post.calls) == 1  # the second final did not wait for Gemini again
    now[0] += 16
    t.transcribe_final(b"a", "audio/webm", "tr")
    assert len(post.calls) == 2  # cooldown over: Gemini is tried again


def test_bad_audio_is_not_a_gemini_outage():
    class Bad:
        def transcribe(self, *a):
            raise AudioDecodeError("x")

    whisper = _Whisper()
    t = GeminiFirstTranscriber(Bad(), whisper, 15)  # type: ignore[arg-type]
    with pytest.raises(AudioDecodeError):
        t.transcribe_final(b"a", "audio/webm", "tr")
    assert whisper.finals == 0


def test_get_transcriber_gemini_first_when_key_set_else_whisper_only():
    assert isinstance(get_transcriber(_gemini_settings()), GeminiFirstTranscriber)
    no_key = Settings(gemini_api_key="", mock_models=False, _env_file=None)
    assert isinstance(get_transcriber(no_key), FasterWhisperTranscriber)
    off = _gemini_settings(stt_backend="whisper")
    assert isinstance(get_transcriber(off), FasterWhisperTranscriber)


def test_whisper_final_uses_beam_5_partial_beam_1_and_meeting_prompt():
    calls = []

    class Model:
        def transcribe(self, audio, **kw):
            calls.append(kw)

            class Info:
                duration = 1.0

            return iter([]), Info()

    w = FasterWhisperTranscriber("small", "cpu", "int8", beam_size=5)
    w._model = Model()
    w.transcribe(b"a", "audio/webm", "tr")
    w.transcribe_final(b"a", "audio/webm", "tr")
    assert [c["beam_size"] for c in calls] == [1, 5]
    assert all(c["condition_on_previous_text"] is False and c["vad_filter"] for c in calls)
    assert "sprint" in calls[0]["initial_prompt"]
