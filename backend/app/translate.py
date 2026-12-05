from typing import Any, Protocol

from app.config import Settings
from app.languages import get_language


class Translator(Protocol):
    def translate(self, text: str, source: str, target: str) -> str: ...


class MockTranslator:
    """Test double: tags the text with the target language code."""

    def translate(self, text: str, source: str, target: str) -> str:
        if source == target:
            return text
        return f"[{target}] {text}"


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


def get_translator(settings: Settings) -> Translator:
    if settings.mock_models or settings.translator_backend == "mock":
        return MockTranslator()
    return NllbTranslator(settings.nllb_model, settings.nllb_device)
