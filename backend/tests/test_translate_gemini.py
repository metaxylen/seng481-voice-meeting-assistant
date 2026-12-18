import json

import pytest

from app.config import Settings
from app.translate import (
    FallbackTranslator,
    GeminiTranslator,
    MockTranslator,
    get_translator,
)


def _reply(data) -> dict:
    return {"candidates": [{"content": {"parts": [{"text": json.dumps(data)}]}}]}


class FakePost:
    def __init__(self, data=None, error: Exception | None = None) -> None:
        self.data, self.error, self.calls = data, error, []

    def __call__(self, url, api_key, body, timeout):
        self.calls.append((url, api_key, body, timeout))
        if self.error:
            raise self.error
        return _reply(self.data)


def _settings(**kw) -> Settings:
    kw.setdefault("mock_models", False)
    # The fake Gemini replies in tr, en and de, so the room is limited to those three.
    kw.setdefault("supported_languages", "tr,en,de")
    return Settings(gemini_api_key="k", _env_file=None, **kw)


def test_one_request_serves_every_target_language():
    post = FakePost({"en": "Good morning.", "de": "Guten Morgen."})
    t = GeminiTranslator(_settings(), post=post)
    assert t.translate("Günaydın.", "tr", "en") == "Good morning."
    assert t.translate("Günaydın.", "tr", "de") == "Guten Morgen."
    assert len(post.calls) == 1
    url, key, body, timeout = post.calls[0]
    assert "gemini-3.1-flash-lite" in url and key == "k" and timeout == 3.0
    assert body["generationConfig"]["responseMimeType"] == "application/json"


def test_same_language_and_empty_text_skip_the_network():
    post = FakePost({})
    t = GeminiTranslator(_settings(), post=post)
    assert t.translate("hi", "en", "en") == "hi"
    assert t.translate("  ", "en", "tr") == "  "
    assert post.calls == []


def test_missing_language_in_reply_raises():
    t = GeminiTranslator(_settings(), post=FakePost({"en": "Hi"}))
    with pytest.raises(ValueError):
        t.translate("Merhaba", "tr", "en")


def test_cache_is_bounded():
    t = GeminiTranslator(_settings(), post=FakePost({"tr": "a", "de": "b"}))
    for i in range(GeminiTranslator.CACHE_SIZE + 10):
        t.translate(f"hello {i}", "en", "tr")
    assert len(t._cache) == GeminiTranslator.CACHE_SIZE


def test_fallback_uses_nllb_then_pauses_gemini():
    now = [0.0]
    broken = GeminiTranslator(_settings(), post=FakePost(error=TimeoutError("slow")))
    t = FallbackTranslator(broken, MockTranslator(), 30, clock=lambda: now[0])
    assert t.translate("hi", "en", "tr") == "[tr] hi"
    calls_after_first = len(broken._post.calls)
    assert t.translate("again", "en", "tr") == "[tr] again"
    assert len(broken._post.calls) == calls_after_first  # paused, Gemini not tried
    now[0] = 31.0
    t.translate("later", "en", "tr")
    assert len(broken._post.calls) == calls_after_first + 1  # tried again after the pause


def test_fallback_prefers_gemini_when_it_works():
    good = GeminiTranslator(_settings(), post=FakePost({"tr": "Merhaba", "de": "Hallo"}))
    t = FallbackTranslator(good, MockTranslator(), 30)
    assert t.translate("Hello", "en", "tr") == "Merhaba"


def test_get_translator_picks_gemini_only_with_a_key():
    s = _settings(translator_backend="auto", warm_up_models=False)
    assert isinstance(get_translator(s), FallbackTranslator)
    no_key = Settings(gemini_api_key="", mock_models=False, _env_file=None)
    assert not isinstance(get_translator(no_key), FallbackTranslator)
    only_nllb = _settings(translator_backend="nllb")
    assert not isinstance(get_translator(only_nllb), FallbackTranslator)
    assert isinstance(get_translator(_settings(mock_models=True)), MockTranslator)
