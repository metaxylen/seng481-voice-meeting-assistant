from app.config import Settings
from app.translate import MockTranslator, NllbTranslator, get_translator


def test_get_translator_mock_backend_setting():
    settings = Settings(mock_models=False, translator_backend="mock")
    assert isinstance(get_translator(settings), MockTranslator)


def test_get_translator_nllb_is_lazy():
    settings = Settings(mock_models=False, translator_backend="nllb", nllb_engine="transformers")
    translator = get_translator(settings)
    assert isinstance(translator, NllbTranslator)
    assert translator._model is None


def test_nllb_same_language_and_blank_skip_model_load():
    translator = NllbTranslator("facebook/nllb-200-distilled-600M", "cpu")
    assert translator.translate("hi", "en", "en") == "hi"
    assert translator.translate("   ", "en", "tr") == "   "
    assert translator._model is None
