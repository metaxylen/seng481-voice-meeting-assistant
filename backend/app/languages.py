from dataclasses import dataclass

from app.config import Settings


@dataclass(frozen=True)
class Language:
    code: str
    name: str
    nllb: str
    whisper: str


LANGUAGES: dict[str, Language] = {
    "tr": Language("tr", "Turkish", "tur_Latn", "tr"),
    "en": Language("en", "English", "eng_Latn", "en"),
    "de": Language("de", "German", "deu_Latn", "de"),
    "fr": Language("fr", "French", "fra_Latn", "fr"),
    "es": Language("es", "Spanish", "spa_Latn", "es"),
}


class UnsupportedLanguage(ValueError):
    pass


def get_language(code: str) -> Language:
    try:
        return LANGUAGES[code]
    except KeyError:
        raise UnsupportedLanguage(f"Unsupported language: {code!r}") from None


def enabled_languages(settings: Settings) -> list[Language]:
    return [get_language(c) for c in settings.supported_language_codes]
