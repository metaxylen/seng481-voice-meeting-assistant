import pytest

from app.translate import NllbTranslator

MODEL = "facebook/nllb-200-distilled-600M"


@pytest.fixture(scope="module")
def translator():
    return NllbTranslator(MODEL, "cpu")


@pytest.mark.slow
def test_real_nllb_english_to_turkish(translator):
    out = translator.translate("Good morning, how are you?", "en", "tr")
    assert out and out != "Good morning, how are you?"


@pytest.mark.slow
def test_real_nllb_turkish_to_english(translator):
    out = translator.translate("Toplantıyı başlatalım.", "tr", "en")
    assert "meeting" in out.lower()
