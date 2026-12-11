import csv
from pathlib import Path

import pytest

from app.stt import MockTranscriber, TranscriptResult
from eval.run_wer import (
    load_references,
    mime_type_for,
    run_models,
    summarize,
    write_results,
)


class ScriptedTranscriber:
    """Returns a fixed text per file content, so WER is known by hand."""

    def __init__(self, texts: dict[bytes, str]) -> None:
        self.texts = texts
        self.calls = 0

    def transcribe(self, audio: bytes, mime_type: str, language: str) -> TranscriptResult:
        self.calls += 1
        return TranscriptResult(text=self.texts[audio], language=language, duration_s=1.0)


def _write_refs(directory: Path, rows: list[tuple[str, str, str]]) -> Path:
    path = directory / "references.csv"
    with path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["file", "language", "reference"])
        writer.writerows(rows)
    return path


def test_mime_type_for_known_and_unknown_extensions() -> None:
    assert mime_type_for(Path("a.wav")) == "audio/wav"
    assert mime_type_for(Path("a.M4A")) == "audio/mp4"
    assert mime_type_for(Path("a.webm")) == "audio/webm"
    assert mime_type_for(Path("a.xyz")) == "application/octet-stream"


def test_load_references_reads_rows_and_rejects_missing_audio(tmp_path: Path) -> None:
    (tmp_path / "en_01.wav").write_bytes(b"x")
    path = _write_refs(tmp_path, [("en_01.wav", "en", "Hello there.")])
    rows = load_references(path)
    assert rows == [("en_01.wav", "en", "Hello there.", tmp_path / "en_01.wav")]

    path = _write_refs(tmp_path, [("missing.wav", "en", "Hello there.")])
    with pytest.raises(FileNotFoundError, match="missing.wav"):
        load_references(path)


def test_load_references_rejects_unknown_language(tmp_path: Path) -> None:
    (tmp_path / "de_01.wav").write_bytes(b"x")
    path = _write_refs(tmp_path, [("de_01.wav", "de", "Hallo.")])
    with pytest.raises(ValueError, match="language"):
        load_references(path)


def test_run_models_computes_wer_per_model_and_language(tmp_path: Path) -> None:
    (tmp_path / "en_01.wav").write_bytes(b"clip-en")
    (tmp_path / "tr_01.wav").write_bytes(b"clip-tr")
    path = _write_refs(
        tmp_path,
        [("en_01.wav", "en", "a b c d"), ("tr_01.wav", "tr", "Toplantı başlıyor")],
    )
    transcribers = {
        "base": ScriptedTranscriber({b"clip-en": "a b x d", b"clip-tr": "toplantı başlıyor"}),
        "small": ScriptedTranscriber({b"clip-en": "a b c d", b"clip-tr": "toplantı"}),
    }
    rows = run_models(load_references(path), ["base", "small"], lambda m: transcribers[m])

    by_key = {(r["model"], r["language"]): r for r in rows}
    assert len(rows) == 4
    assert by_key[("base", "en")]["wer"] == 0.25
    assert by_key[("base", "tr")]["wer"] == 0.0
    assert by_key[("small", "en")]["wer"] == 0.0
    assert by_key[("small", "tr")]["wer"] == 0.5
    assert all(r["n_clips"] == 1 for r in rows)
    # one untimed warm-up call plus one timed call per clip
    assert transcribers["base"].calls == 3


def test_summarize_and_write_results(tmp_path: Path) -> None:
    rows = [
        {"model": "base", "language": "en", "n_clips": 10, "wer": 0.1234, "seconds_per_clip": 0.51}
    ]
    out = tmp_path / "results" / "wer.csv"
    write_results(rows, out)
    with out.open(encoding="utf-8", newline="") as f:
        read = list(csv.DictReader(f))
    assert list(read[0].keys()) == ["model", "language", "n_clips", "wer", "seconds_per_clip"]
    assert read[0]["wer"] == "0.1234"
    table = summarize(rows)
    assert table.splitlines()[0] == "| model | language | n_clips | wer | seconds_per_clip |"
    assert "| base | en | 10 | 0.1234 | 0.51 |" in table


def test_mock_transcriber_runs_through_run_models(tmp_path: Path) -> None:
    (tmp_path / "en_01.wav").write_bytes(b"abc")
    path = _write_refs(tmp_path, [("en_01.wav", "en", "mock transcript")])
    rows = run_models(load_references(path), ["base"], lambda m: MockTranscriber())
    assert rows[0]["wer"] == 0.0
