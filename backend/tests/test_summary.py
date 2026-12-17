from app import summary
from app.config import Settings
from app.rooms import TranscriptEntry
from app.summary import (
    SummaryResult,
    extract_action_items,
    extractive_summary,
    parse_summary_text,
    summarize_meeting,
)

GEMINI_TEXT = "SUMMARY:\nThey agreed on the plan.\nACTION ITEMS:\n- Send the slides\n- Book a room"


def _entries():
    return [
        TranscriptEntry("u1", "p_1", "Ayse", "tr", "Merhaba", {"tr": "Merhaba", "en": "Hello"}, 1.0),
        TranscriptEntry("u2", "p_2", "Bob", "en", "We will send it", {"en": "We will send it"}, 2.0),
    ]


def _settings(**overrides) -> Settings:
    return Settings(_env_file=None, **overrides)


def test_extractive_summary_returns_requested_sentence_count():
    lines = [
        "The budget review covers budget planning. Budget numbers look fine.",
        "Lunch is at noon. The budget needs another review before Friday.",
    ]
    result = extractive_summary(lines, max_sentences=2)
    sentences = [s for s in result.replace("! ", "|").replace(". ", "|").split("|") if s]
    assert len(sentences) == 2
    assert "budget" in result.lower()
    assert "Lunch" not in result


def test_extractive_summary_empty_input():
    assert extractive_summary([]) == ""
    assert extractive_summary(["   "]) == ""


def test_extract_action_items_english():
    lines = ["Doruk will send the slides.", "The weather is nice."]
    assert extract_action_items(lines, "en") == ["Doruk will send the slides."]
    # Languages without their own keyword list use the English one.
    assert extract_action_items(["We should call them."], "fr") == ["We should call them."]


def test_extract_action_items_german():
    lines = [
        "Wir müssen den Bericht fertig machen.",
        "Ich schicke die Zahlen morgen früh.",
        "Bitte aktualisieren Sie die Haushaltsplanung vor Freitag.",
        "Guten Morgen, ich habe den Bericht gelesen.",
    ]
    assert extract_action_items(lines, "de") == lines[:3]


def test_german_sende_matches_only_as_a_whole_word():
    assert extract_action_items(["Sende mir bitte den Link."], "de") == ["Sende mir bitte den Link."]
    assert extract_action_items(["Wir senden die Datei heute."], "de") == ["Wir senden die Datei heute."]
    # "Sender" (broadcaster) and "Sendezeit" (airtime) only share the prefix.
    assert extract_action_items(["Der Sender hat das Spiel gezeigt."], "de") == []
    assert extract_action_items(["Die Sendezeit war am Abend."], "de") == []


def test_german_ich_will_is_not_an_action_item():
    # "will" is an English keyword but plain German for "want": it must not match for German.
    assert extract_action_items(["Ich will die Meinung von allen hören."], "de") == []


def test_extract_action_items_turkish():
    lines = ["Sunumu yarın gönder.", "Hava çok güzel."]
    assert extract_action_items(lines, "tr") == ["Sunumu yarın gönder."]


def test_parse_summary_text_reads_format():
    assert parse_summary_text("SUMMARY:\nA\nACTION ITEMS:\n- x\n- y") == ("A", ["x", "y"])


def test_parse_summary_text_without_format_returns_whole_text():
    assert parse_summary_text("Just some text.") == ("Just some text.", [])


def test_summarize_meeting_uses_gemini_when_key_present(monkeypatch):
    calls = []

    def fake(prompt, settings):
        calls.append(prompt)
        return GEMINI_TEXT

    monkeypatch.setattr(summary, "_call_gemini", fake)
    result = summarize_meeting(_entries(), "en", _settings(GEMINI_API_KEY="k", MOCK_MODELS="0"))
    assert result == SummaryResult(
        "They agreed on the plan.", ["Send the slides", "Book a room"], "gemini"
    )
    assert "English" in calls[0]
    assert "SUMMARY:" in calls[0] and "ACTION ITEMS:" in calls[0]
    assert "Ayse: Hello" in calls[0]


def test_summarize_meeting_falls_back_when_gemini_raises(monkeypatch):
    def boom(prompt, settings):
        raise RuntimeError("quota")

    monkeypatch.setattr(summary, "_call_gemini", boom)
    result = summarize_meeting(_entries(), "en", _settings(GEMINI_API_KEY="k", MOCK_MODELS="0"))
    assert result.backend == "extractive"
    assert result.fallback_reason == "ai_failed"
    assert result.text


def test_summarize_meeting_without_key_is_extractive(monkeypatch):
    def forbidden(prompt, settings):
        raise AssertionError("must not call Gemini")

    monkeypatch.setattr(summary, "_call_gemini", forbidden)
    result = summarize_meeting(_entries(), "en", _settings(MOCK_MODELS="0"))
    assert result.backend == "extractive"
    assert result.fallback_reason == "ai_off"
    # An explicit extractive backend never calls Gemini, even with a key.
    result = summarize_meeting(
        _entries(), "en", _settings(GEMINI_API_KEY="k", SUMMARY_BACKEND="extractive")
    )
    assert result.backend == "extractive"
    assert result.fallback_reason == "ai_off"


def test_summarize_meeting_no_entries():
    assert summarize_meeting([], "en", _settings()) == SummaryResult(
        "No one spoke in this meeting.", [], "extractive"
    )
