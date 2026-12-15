from pathlib import Path

import pytest

from app.config import Settings
from app.translate import Ct2NllbTranslator, NllbTranslator, get_translator


def test_default_engine_is_ctranslate2_and_lazy():
    settings = Settings(mock_models=False, translator_backend="nllb")
    translator = get_translator(settings)
    assert isinstance(translator, Ct2NllbTranslator)
    assert translator._translator is None


def test_engine_transformers_switches_back():
    settings = Settings(mock_models=False, translator_backend="nllb", nllb_engine="transformers")
    assert isinstance(get_translator(settings), NllbTranslator)


def test_same_language_and_blank_skip_model_load():
    translator = Ct2NllbTranslator(Settings(mock_models=False))
    assert translator.translate("hi", "en", "en") == "hi"
    assert translator.translate("  ", "en", "tr") == "  "
    assert translator._translator is None and translator._fallback is None


def test_falls_back_to_transformers_when_ctranslate2_fails(monkeypatch, tmp_path):
    settings = Settings(mock_models=False, nllb_ct2_dir=str(tmp_path / "ct2"))
    translator = Ct2NllbTranslator(settings)

    def broken() -> None:
        raise RuntimeError("no ctranslate2 here")

    monkeypatch.setattr(translator, "_convert_if_missing", broken)

    class FakeFallback:
        def translate(self, text: str, source: str, target: str) -> str:
            return f"fallback:{text}"

    monkeypatch.setattr("app.translate.NllbTranslator", lambda *a, **k: FakeFallback())
    assert translator.translate("hello", "en", "tr") == "fallback:hello"
    assert translator.translate("again", "en", "tr") == "fallback:again"  # no second load try


def test_translate_uses_target_prefix_and_beam_size():
    translator = Ct2NllbTranslator(Settings(mock_models=False, nllb_beam_size=3))
    calls = {}

    class FakeTokenizer:
        src_lang = ""

        def encode(self, text):
            return [10, 11]

        def convert_ids_to_tokens(self, ids):
            return ["a", "b"]

        def convert_tokens_to_ids(self, tokens):
            return [1] * len(tokens)

        def decode(self, ids, skip_special_tokens):
            return "decoded:" + str(len(ids))

    class FakeResult:
        def __init__(self) -> None:
            self.hypotheses = [["tur_Latn", "x", "y"]]

    class FakeCt2:
        def translate_batch(self, batch, **kwargs):
            calls.update(kwargs, batch=batch)
            return [FakeResult()]

    translator._tokenizer = FakeTokenizer()
    translator._translator = FakeCt2()
    assert translator.translate("hello", "en", "tr") == "decoded:2"
    assert calls["target_prefix"] == [["tur_Latn"]]
    assert calls["beam_size"] == 3
    assert translator._tokenizer.src_lang == "eng_Latn"


def test_convert_is_skipped_when_folder_exists(tmp_path: Path):
    (tmp_path / "model.bin").write_bytes(b"x")
    translator = Ct2NllbTranslator(Settings(mock_models=False, nllb_ct2_dir=str(tmp_path)))
    translator._convert_if_missing()  # would raise on a missing ctranslate2 import if it ran


@pytest.mark.parametrize("name", ["warm_up"])
def test_mock_models_have_warm_up(name):
    from app.stt import MockTranscriber
    from app.translate import MockTranslator

    assert getattr(MockTranslator(), name)() is None
    assert getattr(MockTranscriber(), name)() is None
