import csv
from pathlib import Path

import pytest

from app.config import Settings
from eval.metrics import summarize_latencies
from eval.run_latency import (
    FIELDNAMES,
    TARGET_P50_MS,
    build_row,
    describe_machine,
    format_target_line,
    measure_model,
    summarize,
    write_results,
)


def test_summarize_latencies_basic() -> None:
    stats = summarize_latencies([100, 200, 300, 400, 500])
    assert stats["n"] == 5
    assert stats["mean"] == 300
    assert stats["p50"] == 300
    assert stats["p90"] == 500
    assert stats["max"] == 500


def test_summarize_latencies_empty() -> None:
    assert summarize_latencies([]) == {"n": 0, "mean": 0, "p50": 0, "p90": 0, "max": 0}


def test_summarize_latencies_single_value() -> None:
    stats = summarize_latencies([250])
    assert stats == {"n": 1, "mean": 250, "p50": 250, "p90": 250, "max": 250}


def test_summarize_latencies_sorts_and_uses_nearest_rank() -> None:
    # 10 values: p50 is the 5th, p90 the 9th smallest; input order must not matter.
    stats = summarize_latencies([1000, 100, 900, 200, 800, 300, 700, 400, 600, 500])
    assert stats["p50"] == 500
    assert stats["p90"] == 900
    assert stats["max"] == 1000


def _timings(total: int, stt: int, translate: int) -> dict[str, int]:
    return {"total": total, "stt": stt, "translate": translate}


def test_build_row_aggregates_every_column() -> None:
    row = build_row(
        "small",
        [_timings(1000, 600, 300), _timings(2000, 1400, 500), _timings(3000, 2200, 700)],
    )
    assert row == {
        "model": "small",
        "n": 3,
        "mean_ms": 2000,
        "p50_ms": 2000,
        "p90_ms": 3000,
        "max_ms": 3000,
        "stt_mean_ms": 1400,
        "translate_mean_ms": 500,
    }


def test_build_row_without_measurements_is_all_zero() -> None:
    row = build_row("base", [])
    assert row["n"] == 0
    assert row["mean_ms"] == 0
    assert row["stt_mean_ms"] == 0


def test_format_target_line_met_and_missed() -> None:
    met = format_target_line([{"model": "base", "p50_ms": TARGET_P50_MS}])
    assert "base" in met and "MET" in met
    missed = format_target_line([{"model": "small", "p50_ms": TARGET_P50_MS + 1}])
    assert "small" in missed and "MISSED" in missed


def test_write_results_and_summarize(tmp_path: Path) -> None:
    rows = [build_row("base", [_timings(1500, 1000, 400)])]
    output = tmp_path / "out" / "latency.csv"
    write_results(rows, output)
    with output.open(encoding="utf-8", newline="") as f:
        read_back = list(csv.DictReader(f))
    assert list(read_back[0].keys()) == FIELDNAMES
    assert read_back[0]["model"] == "base"
    assert read_back[0]["p50_ms"] == "1500"
    table = summarize(rows).splitlines()
    assert table[0].startswith("| model | n |")
    assert len(table) == 3


def test_describe_machine_mentions_os_and_cpu_count() -> None:
    text = describe_machine()
    assert "CPU" in text
    assert "RAM" in text


@pytest.mark.parametrize("runs", [1, 2])
def test_measure_model_counts_only_timed_utterances(tmp_path: Path, runs: int) -> None:
    clips = []
    for name, language in [("tr_01.wav", "tr"), ("tr_02.wav", "tr"), ("en_01.wav", "en")]:
        path = tmp_path / name
        path.write_bytes(b"fake audio " + name.encode())
        clips.append((name, language, "reference", path))

    settings = Settings(mock_models=True)
    timings = measure_model(settings, clips, runs)

    # warm-up utterances are sent but never counted
    assert len(timings) == len(clips) * runs
    assert all({"stt", "translate", "total"} <= set(t) for t in timings)
    assert all(t["total"] >= t["stt"] for t in timings)
