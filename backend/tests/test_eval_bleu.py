import csv
from pathlib import Path

import pytest

from eval.metrics import compute_bleu

PAIRS_PATH = Path(__file__).resolve().parents[1] / "eval" / "data" / "bleu" / "pairs.csv"


def test_compute_bleu_identical_is_100() -> None:
    refs = ["Hello world.", "The meeting starts at ten."]
    hyps = ["Hello world.", "The meeting starts at ten."]
    assert compute_bleu(refs, hyps) == pytest.approx(100.0)


def test_compute_bleu_different_is_lower() -> None:
    refs = ["The project report is due on Friday.", "Please join the meeting room."]
    hyps = ["The project summary is ready today.", "Please leave the room."]
    score = compute_bleu(refs, hyps)
    assert 0.0 <= score < 100.0


def test_pairs_csv_is_well_formed() -> None:
    with PAIRS_PATH.open("r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        assert reader.fieldnames == ["tr", "en"]
        rows = list(reader)

    assert len(rows) >= 30
    for row in rows:
        assert row["tr"] is not None and row["tr"].strip() != ""
        assert row["en"] is not None and row["en"].strip() != ""
