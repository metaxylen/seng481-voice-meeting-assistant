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


@pytest.mark.slow
def test_real_ctranslate2_nllb_converts_and_translates(tmp_path):
    from app.config import Settings
    from app.translate import Ct2NllbTranslator

    # A fresh folder: this also covers the one-time conversion (about 10 s).
    ct2_dir = tmp_path / "nllb-ct2"
    translator = Ct2NllbTranslator(Settings(mock_models=False, nllb_ct2_dir=str(ct2_dir)))
    translator.warm_up()
    assert (ct2_dir / "model.bin").exists()
    assert translator._fallback is None  # the fast engine really loaded
    assert "meeting" in translator.translate("Toplantıyı başlatalım.", "tr", "en").lower()
    out = translator.translate("Good morning, how are you?", "en", "tr")
    assert out and out != "Good morning, how are you?"
