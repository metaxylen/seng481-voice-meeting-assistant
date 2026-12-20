"""Speech-to-text: one interface, a mock for tests, and faster-whisper for real use."""

import base64
import io
import logging
import time
from collections.abc import Callable
from dataclasses import dataclass
from typing import Protocol

from app.config import Settings
from app.languages import get_language
from app.translate import GEMINI_URL, _http_post

logger = logging.getLogger(__name__)

# Meeting vocabulary: Whisper reads it as "what was said before", which nudges it towards these
# spellings (measured: fewer wrong words on meeting terms).
WHISPER_PROMPTS = {
    "tr": "Toplantı, sprint, backend, frontend, deploy, API, veritabanı, bütçe, müşteri, yapay zekâ.",
    "en": "Meeting, sprint, backend, frontend, deploy, API, database, budget, customer, AI.",
}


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
        partial_beam_size: int = 1,
    ) -> None:
        self.model_size = model_size
        self.device = device
        self.compute_type = compute_type
        self.beam_size = beam_size  # finals
        self.partial_beam_size = partial_beam_size  # partial captions: speed over accuracy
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

    def _run(self, audio: bytes, mime_type: str, language: str, beam_size: int) -> TranscriptResult:
        model = self._load_model()
        try:
            # model.transcribe decodes the audio when it starts, so only this call can mean
            # "bad audio". Errors raised while iterating segments are model crashes: they
            # propagate unchanged and the pipeline reports them as stt_failed.
            segments, info = model.transcribe(
                io.BytesIO(audio),
                language=language,
                vad_filter=True,
                beam_size=beam_size,
                # Each utterance is its own clip: carrying text over only lets one bad guess
                # (or a repeated phrase) leak into the next.
                condition_on_previous_text=False,
                initial_prompt=WHISPER_PROMPTS.get(language),
            )
        except Exception as exc:
            raise AudioDecodeError(f"could not decode audio ({mime_type}): {exc}") from exc
        text = " ".join(segment.text.strip() for segment in list(segments)).strip()
        return TranscriptResult(text=text, language=language, duration_s=float(info.duration))

    def transcribe(self, audio: bytes, mime_type: str, language: str) -> TranscriptResult:
        """Fast path (partial captions)."""
        return self._run(audio, mime_type, language, self.partial_beam_size)

    def transcribe_final(self, audio: bytes, mime_type: str, language: str) -> TranscriptResult:
        return self._run(audio, mime_type, language, self.beam_size)


class GeminiTranscriber:
    """Audio to text with a Gemini audio model. Raises on any failure (timeout, quota, bad
    reply); `GeminiFirstTranscriber` turns that into a Whisper transcription."""

    def __init__(
        self,
        settings: Settings,
        post: Callable[[str, str, dict, float], dict] = _http_post,
    ) -> None:
        self.api_key = settings.gemini_api_key
        self.model = settings.gemini_stt_model
        self.timeout = settings.gemini_stt_timeout_s
        self._post = post

    def transcribe(self, audio: bytes, mime_type: str, language: str) -> TranscriptResult:
        if audio == b"":
            raise AudioDecodeError("empty audio")
        name = get_language(language).name
        prompt = (
            f"Transcribe this {name} speech from a live meeting exactly as spoken. Use correct "
            f"{name} spelling and punctuation. Meeting words such as sprint, backend, deploy and "
            "API may appear. Reply with only the transcript. If there is no clear speech, reply "
            "with nothing."
        )
        body: dict = {
            "contents": [
                {
                    "parts": [
                        {"text": prompt},
                        {
                            "inline_data": {
                                "mime_type": mime_type.split(";")[0] or "audio/webm",
                                "data": base64.b64encode(audio).decode(),
                            }
                        },
                    ]
                }
            ],
            "generationConfig": {"temperature": 0},
        }
        if "transcribe" not in self.model:
            # General Gemini models think by default; transcription does not need it.
            body["generationConfig"]["thinkingConfig"] = {"thinkingBudget": 0}
        reply = self._post(GEMINI_URL.format(model=self.model), self.api_key, body, self.timeout)
        parts = reply["candidates"][0]["content"].get("parts") or []
        text = "".join(part.get("text", "") for part in parts).strip()
        return TranscriptResult(text=text, language=language, duration_s=0.0)

    def warm_up(self) -> None:
        return None


class GeminiFirstTranscriber:
    """Finals: Gemini first, Whisper when Gemini fails. Partials: Whisper only (fast, local).

    After a Gemini failure Whisper handles finals for `cooldown_s` seconds so a quota error or
    outage does not add the timeout to every utterance.
    """

    def __init__(
        self,
        primary: GeminiTranscriber,
        fallback: FasterWhisperTranscriber,
        cooldown_s: float,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.primary = primary
        self.fallback = fallback
        self.cooldown_s = cooldown_s
        self._clock = clock
        self._paused_until = 0.0

    def warm_up(self) -> None:
        self.fallback.warm_up()

    def transcribe(self, audio: bytes, mime_type: str, language: str) -> TranscriptResult:
        return self.fallback.transcribe(audio, mime_type, language)

    def transcribe_final(self, audio: bytes, mime_type: str, language: str) -> TranscriptResult:
        if self._clock() >= self._paused_until:
            try:
                return self.primary.transcribe(audio, mime_type, language)
            except AudioDecodeError:
                raise
            except Exception as exc:  # noqa: BLE001 - any Gemini failure means use Whisper
                self._paused_until = self._clock() + self.cooldown_s
                logger.warning(
                    "Gemini transcription failed (%s); using Whisper for %.0f s",
                    type(exc).__name__,
                    self.cooldown_s,
                )
        return self.fallback.transcribe_final(audio, mime_type, language)


def get_transcriber(settings: Settings) -> Transcriber:
    if settings.mock_models or settings.whisper_backend == "mock":
        return MockTranscriber()
    whisper = FasterWhisperTranscriber(
        settings.whisper_model,
        settings.whisper_device,
        settings.whisper_compute_type,
        settings.whisper_beam_size,
        settings.whisper_cpu_threads,
    )
    if settings.stt_backend in ("auto", "gemini") and settings.gemini_api_key:
        return GeminiFirstTranscriber(
            GeminiTranscriber(settings), whisper, settings.gemini_stt_cooldown_s
        )
    return whisper
