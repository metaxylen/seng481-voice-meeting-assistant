import csv
from pathlib import Path

import pytest

from eval.metrics import compute_wer, normalize_text

WER_DIR = Path(__file__).resolve().parents[1] / "eval" / "data" / "wer"
REFERENCES_PATH = WER_DIR / "references.csv"


def test_normalize_text_handles_turkish_capitals() -> None:
    assert normalize_text("IŞIK İyi!") == "ışık iyi"


def test_normalize_text_strips_punctuation_and_spaces() -> None:
    assert normalize_text("  Hello,   world! ") == "hello world"


def test_compute_wer_perfect_is_zero() -> None:
    refs = ["Toplantı saat onda başlıyor.", "The report is due on Friday."]
    assert compute_wer(refs, list(refs)) == 0.0


def test_compute_wer_one_substitution() -> None:
    assert compute_wer(["a b c d"], ["a b x d"]) == pytest.approx(0.25)


def test_compute_wer_ignores_case_and_punctuation() -> None:
    assert compute_wer(["Hello, World!"], ["hello world"]) == 0.0


def test_compute_wer_hand_computed_corpus() -> None:
    # Corpus WER pools the errors: (1 substitution + 1 deletion + 1 insertion) / (4 + 3 + 3) words.
    refs = ["a b c d", "e f g", "h i j"]
    hyps = ["a b x d", "e g", "h i j k"]
    assert compute_wer(refs, hyps) == pytest.approx(3 / 10)


def test_compute_wer_total_deletion_is_one() -> None:
    assert compute_wer(["one two three"], ["four"]) == pytest.approx(1.0)


def _audio_files() -> list[Path]:
    if not WER_DIR.exists():
        return []
    return [p for p in WER_DIR.iterdir() if p.suffix.lower() in {".wav", ".m4a", ".webm", ".mp3"}]


def test_references_csv_is_well_formed() -> None:
    if not _audio_files():
        pytest.skip("no audio clips in eval/data/wer/ on this machine")
    with REFERENCES_PATH.open("r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        assert reader.fieldnames == ["file", "language", "reference"]
        rows = list(reader)

    for row in rows:
        assert (WER_DIR / row["file"]).is_file(), row["file"]
        assert row["language"] in {"tr", "en"}
        assert row["reference"].strip() != ""
    for language in ("tr", "en"):
        assert sum(1 for row in rows if row["language"] == language) >= 10
