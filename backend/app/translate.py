import json
import logging
import os
import shutil
import threading
import time
import urllib.request
from collections import OrderedDict
from collections.abc import Callable
from pathlib import Path
from typing import Any, Protocol

from app.config import Settings
from app.languages import get_language

logger = logging.getLogger(__name__)


class Translator(Protocol):
    def translate(self, text: str, source: str, target: str) -> str: ...

    def warm_up(self) -> None:
        """Load the model and run one tiny translation so the first real utterance is fast."""


class MockTranslator:
    """Test double: tags the text with the target language code."""

    def translate(self, text: str, source: str, target: str) -> str:
        if source == target:
            return text
        return f"[{target}] {text}"

    def warm_up(self) -> None:
        return None


class NllbTranslator:
    """NLLB-200 translator. The model loads on first use, not at construction."""

    def __init__(self, model_name: str, device: str) -> None:
        self.model_name = model_name
        self.device = device
        self._tokenizer: Any = None
        self._model: Any = None

    def _load(self) -> None:
        if self._model is not None:
            return
        from transformers import AutoModelForSeq2SeqLM, AutoTokenizer

        self._tokenizer = AutoTokenizer.from_pretrained(self.model_name)
        self._model = AutoModelForSeq2SeqLM.from_pretrained(self.model_name).to(self.device)

    def warm_up(self) -> None:
        self.translate("Hello.", "en", "tr")

    def translate(self, text: str, source: str, target: str) -> str:
        if source == target or text.strip() == "":
            return text
        source_nllb = get_language(source).nllb
        target_nllb = get_language(target).nllb
        self._load()
        self._tokenizer.src_lang = source_nllb
        inputs = self._tokenizer(text, return_tensors="pt").to(self.device)
        output = self._model.generate(
            **inputs,
            forced_bos_token_id=self._tokenizer.convert_tokens_to_ids(target_nllb),
            max_length=256,
        )
        return self._tokenizer.batch_decode(output, skip_special_tokens=True)[0]


class Ct2NllbTranslator:
    """NLLB-200 through CTranslate2 (int8 on CPU): the default real translator (T-32).

    The Hugging Face model is converted once into a CTranslate2 folder (about 10 s, about
    600 MB) the first time it is needed; later starts only load that folder. The Hugging Face
    tokenizer is reused. If CTranslate2 cannot load or convert on this machine, the translator
    logs a warning and falls back to the slower `NllbTranslator`, so translation keeps working.
    Not thread-safe, like the other model classes: MODEL_CONCURRENCY must stay 1.
    """

    def __init__(self, settings: Settings) -> None:
        self.model_name = settings.nllb_model
        self.device = settings.nllb_device
        self.compute_type = settings.nllb_compute_type
        self.beam_size = max(1, settings.nllb_beam_size)
        self.threads = settings.nllb_threads
        self.model_dir = Path(os.path.expanduser(settings.nllb_ct2_dir))
        self._tokenizer: Any = None
        self._translator: Any = None
        self._fallback: NllbTranslator | None = None
        self._fallback_settings = settings

    def _convert_if_missing(self) -> None:
        if (self.model_dir / "model.bin").exists():
            return
        from ctranslate2.converters import TransformersConverter

        logger.info(
            "Converting %s to CTranslate2 (one time) into %s", self.model_name, self.model_dir
        )
        self.model_dir.parent.mkdir(parents=True, exist_ok=True)
        # Convert into a temporary folder first so an interrupted run never leaves a broken one.
        tmp_dir = self.model_dir.with_name(self.model_dir.name + ".tmp")
        shutil.rmtree(tmp_dir, ignore_errors=True)
        shutil.rmtree(self.model_dir, ignore_errors=True)
        TransformersConverter(self.model_name).convert(
            str(tmp_dir), quantization=self.compute_type, force=True
        )
        tmp_dir.replace(self.model_dir)

    def _load(self) -> None:
        if self._translator is not None or self._fallback is not None:
            return
        try:
            import ctranslate2
            from transformers import AutoTokenizer

            self._convert_if_missing()
            self._tokenizer = AutoTokenizer.from_pretrained(self.model_name)
            # intra_threads = CPU threads for one translation; 0 lets CTranslate2 choose.
            self._translator = ctranslate2.Translator(
                str(self.model_dir),
                device=self.device,
                compute_type=self.compute_type,
                intra_threads=self.threads,
            )
        except Exception:
            logger.warning(
                "CTranslate2 NLLB is not available here; using the slower transformers NLLB",
                exc_info=True,
            )
            self._tokenizer = None
            self._translator = None
            self._fallback = NllbTranslator(self.model_name, self.device)

    def warm_up(self) -> None:
        self.translate("Hello.", "en", "tr")

    def translate(self, text: str, source: str, target: str) -> str:
        if source == target or text.strip() == "":
            return text
        self._load()
        if self._fallback is not None:
            return self._fallback.translate(text, source, target)
        source_nllb = get_language(source).nllb
        target_nllb = get_language(target).nllb
        self._tokenizer.src_lang = source_nllb
        tokens = self._tokenizer.convert_ids_to_tokens(self._tokenizer.encode(text))
        results = self._translator.translate_batch(
            [tokens],
            target_prefix=[[target_nllb]],
            beam_size=self.beam_size,
            max_decoding_length=256,
        )
        output = results[0].hypotheses[0][1:]  # drop the target language token
        ids = self._tokenizer.convert_tokens_to_ids(output)
        return self._tokenizer.decode(ids, skip_special_tokens=True)


GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"


def _http_post(url: str, api_key: str, body: dict, timeout: float) -> dict:
    request = urllib.request.Request(
        url,
        json.dumps(body).encode(),
        {"Content-Type": "application/json", "x-goog-api-key": api_key},
    )
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.load(response)


class GeminiTranslator:
    """Higher-quality translation with Gemini (measured 32/32 good lines against 19/32 for NLLB).

    One request translates the sentence into every enabled language at once and the answers are
    cached, so the second `translate` call for the same utterance costs nothing. Raises on any
    failure (timeout, quota, bad reply); `FallbackTranslator` turns that into an NLLB translation.
    """

    CACHE_SIZE = 64

    def __init__(
        self,
        settings: Settings,
        post: Callable[[str, str, dict, float], dict] = _http_post,
    ) -> None:
        self.api_key = settings.gemini_api_key
        self.model = settings.gemini_translate_model
        self.timeout = settings.gemini_translate_timeout_s
        self.languages = settings.supported_language_codes
        self._post = post
        self._cache: OrderedDict[tuple[str, str], dict[str, str]] = OrderedDict()
        self._lock = threading.Lock()

    def warm_up(self) -> None:
        return None

    def _prompt(self, text: str, source: str, targets: list[str]) -> str:
        names = {c: get_language(c).name for c in [source, *targets]}
        wanted = ", ".join(f'"{c}" ({names[c]})' for c in targets)
        return (
            f"You translate live meeting speech from {names[source]}. Translate the sentence "
            f"into these languages: {wanted}. Keep names, numbers and meaning exact; keep every "
            "sentence, do not add or drop anything; use natural spoken style. Reply with a JSON "
            "object whose keys are the language codes and whose values are the translations.\n\n"
            f"{text}"
        )

    def _request(self, text: str, source: str, targets: list[str]) -> dict[str, str]:
        body = {
            "contents": [{"parts": [{"text": self._prompt(text, source, targets)}]}],
            "generationConfig": {
                "temperature": 0,
                "responseMimeType": "application/json",
                "thinkingConfig": {"thinkingBudget": 0},
            },
        }
        reply = self._post(GEMINI_URL.format(model=self.model), self.api_key, body, self.timeout)
        raw = reply["candidates"][0]["content"]["parts"][0]["text"]
        data = json.loads(raw)
        result = {}
        for code in targets:
            value = data.get(code)
            if not isinstance(value, str) or not value.strip():
                raise ValueError(f"Gemini returned no {code} translation")
            result[code] = value.strip()
        return result

    def translate(self, text: str, source: str, target: str) -> str:
        if source == target or text.strip() == "":
            return text
        key = (source, text)
        with self._lock:
            cached = self._cache.get(key)
            if cached is not None and target in cached:
                return cached[target]
        targets = [c for c in self.languages if c != source]
        if target not in targets:
            targets.append(target)
        result = self._request(text, source, targets)
        with self._lock:
            self._cache[key] = result
            while len(self._cache) > self.CACHE_SIZE:
                self._cache.popitem(last=False)
        return result[target]


class FallbackTranslator:
    """Try the primary translator; on failure use the fallback and pause the primary for a while.

    The pause keeps a quota error or an outage from adding the primary's timeout to every
    utterance of a live meeting.
    """

    def __init__(
        self,
        primary: Translator,
        fallback: Translator,
        cooldown_s: float,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.primary = primary
        self.fallback = fallback
        self.cooldown_s = cooldown_s
        self._clock = clock
        self._paused_until = 0.0

    def warm_up(self) -> None:
        self.fallback.warm_up()  # NLLB must be ready before the first outage
        self.primary.warm_up()

    def translate(self, text: str, source: str, target: str) -> str:
        if source == target or text.strip() == "":
            return text
        if self._clock() >= self._paused_until:
            try:
                return self.primary.translate(text, source, target)
            except Exception as exc:  # noqa: BLE001 - any Gemini failure means use NLLB
                self._paused_until = self._clock() + self.cooldown_s
                logger.warning(
                    "Gemini translation failed (%s); using NLLB for %.0f s",
                    type(exc).__name__,
                    self.cooldown_s,
                )
        return self.fallback.translate(text, source, target)


def get_translator(settings: Settings) -> Translator:
    if settings.mock_models or settings.translator_backend == "mock":
        return MockTranslator()
    if settings.nllb_engine == "ctranslate2":
        nllb: Translator = Ct2NllbTranslator(settings)
    else:
        nllb = NllbTranslator(settings.nllb_model, settings.nllb_device)
    wants_gemini = settings.translator_backend in ("auto", "gemini")
    if wants_gemini and settings.gemini_api_key:
        return FallbackTranslator(
            GeminiTranslator(settings), nllb, settings.gemini_translate_cooldown_s
        )
    return nllb
