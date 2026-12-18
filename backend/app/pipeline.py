"""One utterance: audio in, transcript for the speaker, translations for everyone else."""

import asyncio
import base64
import binascii
import logging
import time
import weakref

from app.protocol import (
    CaptionPartialMessage,
    ErrorCode,
    ErrorMessage,
    PartialAudioMessage,
    Timings,
    TranscriptMessage,
    TranslationMessage,
    TtsAudioMessage,
    UtteranceMessage,
    to_json,
)
from app.rooms import Participant, Room, TranscriptEntry
from app.services import Services
from app.stt import AudioDecodeError
from app.tts import voice_for_speaker

logger = logging.getLogger(__name__)

# One semaphore per (event loop, size): an asyncio.Semaphore binds to the loop that first
# uses it, and every test (and uvicorn reload) can run its own loop.
_semaphores: "weakref.WeakKeyDictionary[asyncio.AbstractEventLoop, dict[int, asyncio.Semaphore]]" = (
    weakref.WeakKeyDictionary()
)


def get_model_semaphore(size: int) -> asyncio.Semaphore:
    # WARNING: the model classes are NOT thread-safe. NllbTranslator shares one tokenizer
    # (src_lang is set per call) and both FasterWhisperTranscriber and NllbTranslator load
    # their model lazily without a lock. They are safe only because this semaphore keeps
    # MODEL_CONCURRENCY at 1. Never raise that setting above 1.
    loop = asyncio.get_running_loop()
    per_loop = _semaphores.setdefault(loop, {})
    if size not in per_loop:
        per_loop[size] = asyncio.Semaphore(size)
    return per_loop[size]


def _error_message(code: ErrorCode, message: str, utterance_id: str) -> dict:
    return to_json(ErrorMessage(code=str(code), message=message, utterance_id=utterance_id))


async def _send_quietly(participant: Participant, message: dict) -> None:
    """Send to one participant; the socket may be gone, which must not break the pipeline."""
    try:
        await participant.send(message)
    except Exception:  # noqa: BLE001 - a closed socket is normal here
        logger.debug("send to %s failed", participant.participant_id)


async def _send_error(
    speaker: Participant, code: ErrorCode, message: str, utterance_id: str
) -> None:
    await _send_quietly(speaker, _error_message(code, message, utterance_id))


def _decode_audio(audio_b64: str) -> bytes | None:
    try:
        return base64.b64decode(audio_b64, validate=True)
    except (binascii.Error, ValueError):
        return None


def _ms_since(start: float) -> int:
    return int((time.perf_counter() - start) * 1000)


async def _send_tts(
    services: Services,
    utterance_id: str,
    recipients: list[tuple[Participant, str, str]],
    speaker: Participant | None = None,
) -> None:
    """Read translations aloud for the participants who asked for it (T-24).

    Runs after every translation went out, so subtitles never wait for ElevenLabs. Audio is
    made once per language and shared, which saves the free characters. A failure only
    means no audio: it is logged and no error message is sent (the client shows a toast).
    """
    synthesizer = services.synthesizer
    if synthesizer is None or not recipients:
        return
    # Dubbing (T-45): each speaker keeps one voice for the whole meeting.
    voices = services.settings.dub_voice_list
    voice_id = voice_for_speaker(speaker.participant_id, voices) if speaker else None
    voice_index = voices.index(voice_id) if voice_id in voices else None
    audio_by_language: dict[str, str | None] = {}
    for participant, language, text in recipients:
        if language not in audio_by_language:
            try:
                # a network call, not a model: it does not need the model semaphore
                audio = await asyncio.to_thread(synthesizer.synthesize, text, language, voice_id)
                audio_by_language[language] = base64.b64encode(audio).decode() if audio else None
            except Exception:  # TtsError or anything else: no audio
                logger.exception("text-to-speech failed for utterance %s", utterance_id)
                audio_by_language[language] = None
        audio_b64 = audio_by_language[language]
        if audio_b64 is not None:
            await _send_quietly(
                participant,
                to_json(
                    TtsAudioMessage(
                        utterance_id=utterance_id,
                        mime_type="audio/mpeg",
                        audio_b64=audio_b64,
                        speaker_id=speaker.participant_id if speaker else None,
                        voice=voice_index,
                    )
                ),
            )


async def process_utterance(
    room: Room, speaker: Participant, msg: UtteranceMessage, services: Services
) -> None:
    settings = services.settings
    utterance_id = msg.utterance_id
    total_start = time.perf_counter()

    if room.ended:
        await _send_error(
            speaker, ErrorCode.MEETING_ENDED, "The meeting has ended.", utterance_id
        )
        return

    # Cheap size checks first: refuse before decoding or queueing anything.
    # Base64 uses 4 characters per 3 bytes, so a string far above the limit is rejected
    # without allocating the decoded bytes.
    if len(msg.audio_b64) > (settings.max_audio_bytes // 3 + 1) * 4 + 4:
        await _send_error(speaker, ErrorCode.AUDIO_TOO_LARGE, "Audio is too large.", utterance_id)
        return
    audio = _decode_audio(msg.audio_b64)
    if not audio:
        await _send_error(speaker, ErrorCode.AUDIO_EMPTY, "Audio is empty.", utterance_id)
        return
    if len(audio) > settings.max_audio_bytes:
        await _send_error(speaker, ErrorCode.AUDIO_TOO_LARGE, "Audio is too large.", utterance_id)
        return
    if msg.duration_ms > settings.max_utterance_seconds * 1000:
        await _send_error(
            speaker, ErrorCode.AUDIO_TOO_LARGE, "Utterance is too long.", utterance_id
        )
        return

    semaphore = get_model_semaphore(settings.model_concurrency)

    stt_start = time.perf_counter()
    try:
        async with semaphore:
            transcribe_final = getattr(
                services.transcriber, "transcribe_final", services.transcriber.transcribe
            )
            result = await asyncio.to_thread(
                transcribe_final, audio, msg.mime_type, speaker.language
            )
    except AudioDecodeError:
        await _send_error(speaker, ErrorCode.AUDIO_EMPTY, "Audio could not be decoded.", utterance_id)
        return
    except Exception:
        logger.exception("transcription failed for utterance %s", utterance_id)
        await _send_error(speaker, ErrorCode.STT_FAILED, "Transcription failed.", utterance_id)
        return
    stt_ms = _ms_since(stt_start)

    text = result.text.strip()
    if not text:
        await _send_error(speaker, ErrorCode.NO_SPEECH, "No speech detected.", utterance_id)
        return

    ts = time.time()
    await _send_quietly(
        speaker,
        to_json(
            TranscriptMessage(
                utterance_id=utterance_id,
                speaker_id=speaker.participant_id,
                speaker_name=speaker.name,
                language=speaker.language,
                text=text,
                ts=ts,
            )
        ),
    )

    # Translate once per distinct target language, however many people speak it.
    translations: dict[str, str] = {speaker.language: text}
    translate_start = time.perf_counter()
    targets = room.target_languages(speaker.participant_id) - {speaker.language}
    try:
        for target in sorted(targets):
            async with semaphore:
                translations[target] = await asyncio.to_thread(
                    services.translator.translate, text, speaker.language, target
                )
    except Exception:
        logger.exception("translation failed for utterance %s", utterance_id)
        await _send_error(
            speaker, ErrorCode.TRANSLATION_FAILED, "Translation failed.", utterance_id
        )
        return
    translate_ms = _ms_since(translate_start)

    timings = Timings(stt=stt_ms, translate=translate_ms, total=_ms_since(total_start))
    tts_recipients: list[tuple[Participant, str, str]] = []
    deliveries: list[tuple[Participant, dict]] = []

    def caption(participant: Participant, target_language: str) -> dict:
        # A peer who joined while the models ran has no translation: send the
        # source text, honestly marked as not translated.
        translated = target_language != speaker.language and target_language in translations
        return to_json(
            TranslationMessage(
                utterance_id=utterance_id,
                speaker_id=speaker.participant_id,
                speaker_name=speaker.name,
                source_language=speaker.language,
                target_language=target_language,
                source_text=text,
                text=translations.get(target_language, text),
                translated=translated,
                ts=ts,
                timings_ms=timings,
            )
        )

    stage_languages = room.stage_languages() - {speaker.language} or {speaker.language}
    for participant in list(room.participants.values()):
        if participant.participant_id == speaker.participant_id:
            continue
        if participant.stage:
            # The projector shows two languages side by side: one caption per room language.
            deliveries += [(participant, caption(participant, lang)) for lang in sorted(stage_languages)]
            continue
        message = caption(participant, participant.language)
        if participant.tts and message["translated"]:
            tts_recipients.append((participant, participant.language, message["text"]))
        deliveries.append((participant, message))
    # Stored before the captions go out: anyone who reads the transcript after a caption sees it.
    room.entries.append(
        TranscriptEntry(
            utterance_id=utterance_id,
            speaker_id=speaker.participant_id,
            speaker_name=speaker.name,
            source_language=speaker.language,
            source_text=text,
            translations=translations,
            ts=ts,
        )
    )
    room.touch()
    # All at once, so 80 phones do not wait for each other; one failing send never stops the others.
    await asyncio.gather(*(_send_quietly(p, m) for p, m in deliveries))

    await _send_tts(services, utterance_id, tts_recipients, speaker)


# Live partial captions. A partial is a cheap, best-effort transcription of the audio so far:
# one per speaker at a time, never queued behind the final, never translated or spoken.
PARTIAL_MIN_GAP_S = 0.5
PARTIAL_MAX_MS = 15_000


async def process_partial(
    room: Room, speaker: Participant, msg: PartialAudioMessage, services: Services
) -> None:
    """Transcribe the audio so far and show the text to the room. Every failure is silent."""
    settings = services.settings
    utterance_id = msg.utterance_id
    now = time.monotonic()
    if (
        room.ended
        or speaker.partial_busy
        or now - speaker.partial_last < PARTIAL_MIN_GAP_S
        or utterance_id in speaker.finished_ids
        or msg.duration_ms > PARTIAL_MAX_MS
        or len(msg.audio_b64) > (settings.max_audio_bytes // 3 + 1) * 4 + 4
    ):
        return
    audio = _decode_audio(msg.audio_b64)
    if not audio or len(audio) > settings.max_audio_bytes:
        return
    semaphore = get_model_semaphore(settings.model_concurrency)
    if semaphore.locked():
        return  # a final (or a test) is using the model: a partial never makes it wait longer
    speaker.partial_busy = True
    speaker.partial_last = now
    try:
        async with semaphore:
            result = await asyncio.to_thread(
                services.transcriber.transcribe, audio, msg.mime_type, speaker.language
            )
    except Exception:  # noqa: BLE001 - undecodable audio or a model error: just no partial
        logger.debug("partial transcription failed for utterance %s", utterance_id)
        return
    finally:
        speaker.partial_busy = False
    text = result.text.strip()
    # The final may have been received while the model ran: then this partial is stale.
    if not text or room.ended or utterance_id in speaker.finished_ids:
        return
    message = to_json(
        CaptionPartialMessage(
            participant_id=speaker.participant_id,
            name=speaker.name,
            language=speaker.language,
            utterance_id=utterance_id,
            text=text,
        )
    )
    # Speakers and the projector; audience phones skip partials to save their data.
    recipients = [p for p in list(room.participants.values()) if not p.viewer or p.stage]
    await asyncio.gather(*(_send_quietly(p, message) for p in recipients))
