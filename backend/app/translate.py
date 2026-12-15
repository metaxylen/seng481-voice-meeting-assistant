import logging
import os
import shutil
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

        logger.info("Converting %s to CTranslate2 (one time) into %s", self.model_name, self.model_dir)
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


def get_translator(settings: Settings) -> Translator:
    if settings.mock_models or settings.translator_backend == "mock":
        return MockTranslator()
    if settings.nllb_engine == "ctranslate2":
        return Ct2NllbTranslator(settings)
    return NllbTranslator(settings.nllb_model, settings.nllb_device)
