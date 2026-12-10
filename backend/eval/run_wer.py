"""Run Whisper WER evaluation across models on recorded Turkish and English clips."""

from __future__ import annotations

import argparse
import csv
import time
from collections import defaultdict
from pathlib import Path

from app.stt import FasterWhisperTranscriber
from eval.metrics import compute_wer

EVAL_DIR = Path(__file__).resolve().parent
REFERENCES_PATH = EVAL_DIR / "data" / "wer" / "references.csv"
RESULTS_PATH = EVAL_DIR / "results" / "wer.csv"

MIME_BY_SUFFIX = {
    ".wav": "audio/wav",
    ".webm": "audio/webm",
    ".m4a": "audio/mp4",
    ".mp3": "audio/mpeg",
    ".ogg": "audio/ogg",
}


def load_references(path: Path = REFERENCES_PATH) -> list[dict[str, str]]:
    with path.open("r", encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def evaluate_models(
    models: list[str],
    references_path: Path = REFERENCES_PATH,
    results_path: Path = RESULTS_PATH,
) -> list[dict[str, object]]:
    rows = load_references(references_path)
    base_dir = references_path.parent

    by_lang: dict[str, list[dict[str, str]]] = defaultdict(list)
    for row in rows:
        by_lang[row["language"]].append(row)

    results: list[dict[str, object]] = []
    for model_name in models:
        transcriber = FasterWhisperTranscriber(model_name, "cpu", "int8")
        for lang in sorted(by_lang.keys()):
            items = by_lang[lang]
            refs: list[str] = []
            hyps: list[str] = []
            total_s = 0.0
            for item in items:
                audio_path = base_dir / item["file"]
                audio_bytes = audio_path.read_bytes()
                mime = MIME_BY_SUFFIX.get(audio_path.suffix.lower(), "audio/wav")
                t0 = time.perf_counter()
                out = transcriber.transcribe(audio_bytes, mime, lang)
                total_s += time.perf_counter() - t0
                refs.append(item["reference"])
                hyps.append(out.text)

            score = compute_wer(refs, hyps)
            sec_per_clip = total_s / len(items) if items else 0.0
            results.append(
                {
                    "model": model_name,
                    "language": lang,
                    "n_clips": len(items),
                    "wer": round(score, 4),
                    "seconds_per_clip": round(sec_per_clip, 4),
                }
            )

    results_path.parent.mkdir(parents=True, exist_ok=True)
    with results_path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(
            f, fieldnames=["model", "language", "n_clips", "wer", "seconds_per_clip"]
        )
        writer.writeheader()
        writer.writerows(results)

    return results


def format_markdown_table(results: list[dict[str, object]]) -> str:
    lines = [
        "| model | language | n_clips | wer | seconds_per_clip |",
        "| --- | --- | --- | --- | --- |",
    ]
    for r in results:
        lines.append(
            f"| {r['model']} | {r['language']} | {r['n_clips']} | "
            f"{r['wer']:.4f} | {r['seconds_per_clip']:.4f} |"
        )
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description="Run Whisper WER evaluation.")
    parser.add_argument(
        "--models",
        nargs="+",
        default=["base", "small"],
        help="Whisper model sizes to evaluate (default: base small)",
    )
    args = parser.parse_args()
    results = evaluate_models(args.models)
    print(format_markdown_table(results))


if __name__ == "__main__":
    main()
