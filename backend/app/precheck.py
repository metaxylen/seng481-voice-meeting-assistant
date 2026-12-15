"""The pre-join check (ready screen): one test sentence through the real models.

The answer goes only to the sender, nothing is stored and no room is touched, so a test
never shows up in a meeting's transcript or summary.
"""

import asyncio
import logging
import time

from app.pipeline import _decode_audio, _ms_since, get_model_semaphore
from app.protocol import (
    ErrorCode,
    ErrorMessage,
    TestResultMessage,
    TestUtteranceMessage,
    Timings,
    to_json,
)
from app.rooms import Send
from app.services import Services
from app.stt import AudioDecodeError

logger = logging.getLogger(__name__)


def _error(code: ErrorCode, message: str, utterance_id: str) -> dict:
    return to_json(ErrorMessage(code=str(code), message=message, utterance_id=utterance_id))


async def process_test_utterance(send: Send, msg: TestUtteranceMessage, services: Services) -> None:
    """Transcribe and translate a test sentence and answer through `send` (the sender's socket)."""
    try:
        reply = await _run_test(msg, services)
    except Exception:
        logger.exception("test utterance %s failed", msg.utterance_id)
        reply = _error(ErrorCode.STT_FAILED, "The test failed.", msg.utterance_id)
    try:
        await send(reply)
    except Exception:  # noqa: BLE001 - the socket may be gone: normal
        logger.debug("test reply could not be sent")


async def _run_test(msg: TestUtteranceMessage, services: Services) -> dict:
    settings = services.settings
    uid = msg.utterance_id
    start = time.perf_counter()

    supported = settings.supported_language_codes
    if msg.language not in supported or any(t not in supported for t in msg.target_languages):
        return _error(ErrorCode.UNSUPPORTED_LANGUAGE, "That language is not supported.", uid)
    if len(msg.audio_b64) > (settings.max_audio_bytes // 3 + 1) * 4 + 4:
        return _error(ErrorCode.AUDIO_TOO_LARGE, "Audio is too large.", uid)
    audio = _decode_audio(msg.audio_b64)
    if not audio:
        return _error(ErrorCode.AUDIO_EMPTY, "Audio is empty.", uid)
    if len(audio) > settings.max_audio_bytes:
        return _error(ErrorCode.AUDIO_TOO_LARGE, "Audio is too large.", uid)
    if msg.duration_ms > settings.max_utterance_seconds * 1000:
        return _error(ErrorCode.AUDIO_TOO_LARGE, "Utterance is too long.", uid)

    semaphore = get_model_semaphore(settings.model_concurrency)
    stt_start = time.perf_counter()
    try:
        async with semaphore:
            result = await asyncio.to_thread(
                services.transcriber.transcribe, audio, msg.mime_type, msg.language
            )
    except AudioDecodeError:
        return _error(ErrorCode.AUDIO_EMPTY, "Audio could not be decoded.", uid)
    except Exception:
        logger.exception("test transcription failed for %s", uid)
        return _error(ErrorCode.STT_FAILED, "Transcription failed.", uid)
    stt_ms = _ms_since(stt_start)

    text = result.text.strip()
    if not text:
        return _error(ErrorCode.NO_SPEECH, "No speech detected.", uid)

    translations: dict[str, str] = {}
    translate_start = time.perf_counter()
    try:
        for target in dict.fromkeys(msg.target_languages):  # unique, in the order asked
            if target == msg.language:
                continue
            async with semaphore:
                translations[target] = await asyncio.to_thread(
                    services.translator.translate, text, msg.language, target
                )
    except Exception:
        logger.exception("test translation failed for %s", uid)
        return _error(ErrorCode.TRANSLATION_FAILED, "Translation failed.", uid)
    translate_ms = _ms_since(translate_start)

    return to_json(
        TestResultMessage(
            utterance_id=uid,
            language=msg.language,
            text=text,
            translations=translations,
            timings_ms=Timings(stt=stt_ms, translate=translate_ms, total=_ms_since(start)),
        )
    )
