"""Speech-to-text: one interface, a mock for tests, and faster-whisper for real use."""

import io
from dataclasses import dataclass
from typing import Protocol

from app.config import Settings


@dataclass
class TranscriptResult:
    text: str
    language: str
    duration_s: float


class AudioDecodeError(Exception):
    """The audio bytes could not be decoded."""


class Transcriber(Protocol):
    def transcribe(self, audio: bytes, mime_type: str, language: str) -> TranscriptResult: ...

    def warm_up(self) -> None:
        """Load the model and run one tiny transcription so the first real utterance is fast."""


class MockTranscriber:
    def warm_up(self) -> None:
        return None

    def transcribe(self, audio: bytes, mime_type: str, language: str) -> TranscriptResult:
        if audio == b"":
            raise AudioDecodeError("empty audio")
        text = "" if audio == b"silence" else "mock transcript"
        return TranscriptResult(text=text, language=language, duration_s=1.0)


class FasterWhisperTranscriber:
    def __init__(
        self,
        model_size: str,
        device: str,
        compute_type: str,
        beam_size: int = 5,
        cpu_threads: int = 0,
    ) -> None:
        self.model_size = model_size
        self.device = device
        self.compute_type = compute_type
        self.beam_size = beam_size
        self.cpu_threads = cpu_threads  # 0 = faster-whisper default
        self._model = None

    def _load_model(self):
        if self._model is None:
            from faster_whisper import WhisperModel  # lazy: CI has no model packages

            self._model = WhisperModel(
                self.model_size,
                device=self.device,
                compute_type=self.compute_type,
                cpu_threads=self.cpu_threads,
            )
        return self._model

    def warm_up(self) -> None:
        import numpy as np

        model = self._load_model()
        # One second of silence: runs the encoder and the voice-activity filter once.
        segments, _ = model.transcribe(
            np.zeros(16000, dtype=np.float32), language="en", vad_filter=True, beam_size=1
        )
        list(segments)

    def transcribe(self, audio: bytes, mime_type: str, language: str) -> TranscriptResult:
        model = self._load_model()
        try:
            # model.transcribe decodes the audio when it starts, so only this call can mean
            # "bad audio". Errors raised while iterating segments are model crashes: they
            # propagate unchanged and the pipeline reports them as stt_failed.
            segments, info = model.transcribe(
                io.BytesIO(audio), language=language, vad_filter=True, beam_size=self.beam_size
            )
        except Exception as exc:
            raise AudioDecodeError(f"could not decode audio ({mime_type}): {exc}") from exc
        text = " ".join(segment.text.strip() for segment in list(segments)).strip()
        return TranscriptResult(text=text, language=language, duration_s=float(info.duration))


def get_transcriber(settings: Settings) -> Transcriber:
    if settings.mock_models or settings.whisper_backend == "mock":
        return MockTranscriber()
    return FasterWhisperTranscriber(
        settings.whisper_model,
        settings.whisper_device,
        settings.whisper_compute_type,
        settings.whisper_beam_size,
        settings.whisper_cpu_threads,
    )
