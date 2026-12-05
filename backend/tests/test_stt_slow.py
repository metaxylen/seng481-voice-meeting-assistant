from pathlib import Path

import pytest

from app.stt import FasterWhisperTranscriber

SILENCE = Path(__file__).parent / "fixtures" / "silence.wav"


@pytest.mark.slow
def test_real_whisper_silence_returns_empty():
    transcriber = FasterWhisperTranscriber("tiny", "cpu", "int8")
    result = transcriber.transcribe(SILENCE.read_bytes(), "audio/wav", "en")
    assert result.text == ""
