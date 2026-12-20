from app import languages
from app.config import get_settings
from app.translate import MockTranslator, get_translator


def test_mock_translator_prefixes_target():
    assert MockTranslator().translate("hi", "en", "tr") == "[tr] hi"


def test_mock_translator_same_language_unchanged():
    assert MockTranslator().translate("hi", "en", "en") == "hi"


def test_get_translator_mock_in_tests():
    assert isinstance(get_translator(get_settings()), MockTranslator)


def test_nllb_codes_are_mapped():
    assert languages.get_language("tr").nllb == "tur_Latn"


def test_mock_translator_handles_german_both_ways():
    t = MockTranslator()
    assert t.translate("Merhaba", "tr", "de") == "[de] Merhaba"
    assert t.translate("Hallo", "de", "en") == "[en] Hallo"
