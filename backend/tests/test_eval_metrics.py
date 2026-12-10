"""Unit tests for WER evaluation metrics and reference dataset."""

from __future__ import annotations

import csv
from pathlib import Path

import pytest

from eval.metrics import compute_wer, normalize_text

WER_DIR = Path(__file__).resolve().parents[1] / "eval" / "data" / "wer"
REFERENCES_CSV = WER_DIR / "references.csv"


def test_normalize_text_handles_turkish_capitals() -> None:
    assert normalize_text("IŞIK İyi!") == "ışık iyi"


def test_normalize_text_strips_punctuation_and_spaces() -> None:
    assert normalize_text("  Hello,   world! ") == "hello world"


def test_compute_wer_perfect_is_zero() -> None:
    assert compute_wer(["Merhaba dünya!"], ["merhaba dünya"]) == 0.0


def test_compute_wer_one_substitution() -> None:
    assert compute_wer(["a b c d"], ["a b x d"]) == pytest.approx(0.25)


def test_references_csv_is_well_formed() -> None:
    assert REFERENCES_CSV.exists(), "references.csv must exist"
    with REFERENCES_CSV.open("r", encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))

    counts = {"tr": 0, "en": 0}
    for row in rows:
        lang = row["language"]
        assert lang in {"tr", "en"}
        assert row["reference"].strip() != ""
        counts[lang] += 1

    assert counts["tr"] >= 10
    assert counts["en"] >= 10

    audio_files = [
        p for p in WER_DIR.iterdir() if p.suffix.lower() in {".wav", ".m4a", ".webm", ".mp3", ".ogg"}
    ]
    if not audio_files:
        pytest.skip("no local audio clips in eval/data/wer/")

    for row in rows:
        assert (WER_DIR / row["file"]).exists(), f"missing audio file: {row['file']}"
