import pytest

from app.config import Settings
from app.languages import UnsupportedLanguage, enabled_languages, get_language


def test_get_language_known():
    assert get_language("tr").nllb == "tur_Latn"
    assert get_language("en").nllb == "eng_Latn"


def test_get_language_unknown_raises():
    with pytest.raises(UnsupportedLanguage):
        get_language("xx")


def test_enabled_languages_follows_settings(monkeypatch):
    monkeypatch.setenv("SUPPORTED_LANGUAGES", "tr,en,de")
    codes = [lang.code for lang in enabled_languages(Settings(_env_file=None))]
    assert codes == ["tr", "en", "de"]
