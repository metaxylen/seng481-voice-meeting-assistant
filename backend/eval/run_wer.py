import argparse
import csv
import time
from collections.abc import Callable
from pathlib import Path

from app.stt import FasterWhisperTranscriber, Transcriber
from eval.metrics import compute_wer

EVAL_DIR = Path(__file__).resolve().parent
DEFAULT_DATA_PATH = EVAL_DIR / "data" / "wer" / "references.csv"
DEFAULT_OUTPUT_PATH = EVAL_DIR / "results" / "wer.csv"

LANGUAGES = ("tr", "en")
MIME_TYPES = {
    ".wav": "audio/wav",
    ".m4a": "audio/mp4",
    ".mp4": "audio/mp4",
    ".webm": "audio/webm",
    ".mp3": "audio/mpeg",
    ".ogg": "audio/ogg",
}

# (file name, language, reference text, path of the audio file)
Clip = tuple[str, str, str, Path]


def mime_type_for(path: Path) -> str:
    return MIME_TYPES.get(path.suffix.lower(), "application/octet-stream")


def load_references(csv_path: Path) -> list[Clip]:
    clips: list[Clip] = []
    with csv_path.open("r", encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            file_name = (row.get("file") or "").strip()
            language = (row.get("language") or "").strip()
            reference = (row.get("reference") or "").strip()
            if not (file_name and language and reference):
                continue
            if language not in LANGUAGES:
                raise ValueError(f"unknown language {language!r} for {file_name}")
            audio_path = csv_path.parent / file_name
            if not audio_path.is_file():
                raise FileNotFoundError(
                    f"{file_name} is listed in {csv_path.name} but missing in {csv_path.parent}"
                )
            clips.append((file_name, language, reference, audio_path))
    return clips


def evaluate_model(
    transcriber: Transcriber, model: str, clips: list[Clip]
) -> list[dict[str, object]]:
    """Transcribe every clip with one model and return one result row per language."""
    # Untimed warm-up on the first clip so model loading is not counted in seconds_per_clip.
    _, warm_language, _, warm_path = clips[0]
    transcriber.transcribe(warm_path.read_bytes(), mime_type_for(warm_path), warm_language)

    rows: list[dict[str, object]] = []
    for language in LANGUAGES:
        language_clips = [clip for clip in clips if clip[1] == language]
        if not language_clips:
            continue
        references: list[str] = []
        hypotheses: list[str] = []
        elapsed = 0.0
        for _, _, reference, audio_path in language_clips:
            audio = audio_path.read_bytes()
            started = time.perf_counter()
            result = transcriber.transcribe(audio, mime_type_for(audio_path), language)
            elapsed += time.perf_counter() - started
            references.append(reference)
            hypotheses.append(result.text)
        rows.append(
            {
                "model": model,
                "language": language,
                "n_clips": len(language_clips),
                "wer": round(compute_wer(references, hypotheses), 4),
                "seconds_per_clip": round(elapsed / len(language_clips), 2),
            }
        )
    return rows


def run_models(
    clips: list[Clip],
    models: list[str],
    make_transcriber: Callable[[str], Transcriber],
) -> list[dict[str, object]]:
    rows: list[dict[str, object]] = []
    for model in models:
        rows.extend(evaluate_model(make_transcriber(model), model, clips))
    return rows


FIELDNAMES = ["model", "language", "n_clips", "wer", "seconds_per_clip"]


def write_results(rows: list[dict[str, object]], output_path: Path) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=FIELDNAMES)
        writer.writeheader()
        writer.writerows(rows)


def summarize(rows: list[dict[str, object]]) -> str:
    lines = [
        "| " + " | ".join(FIELDNAMES) + " |",
        "| " + " | ".join("---" for _ in FIELDNAMES) + " |",
    ]
    for row in rows:
        lines.append("| " + " | ".join(str(row[name]) for name in FIELDNAMES) + " |")
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate Whisper sizes with WER.")
    parser.add_argument("--models", nargs="+", default=["base", "small"])
    parser.add_argument("--data", type=Path, default=DEFAULT_DATA_PATH)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT_PATH)
    args = parser.parse_args()

    clips = load_references(args.data)
    rows = run_models(
        clips, args.models, lambda model: FasterWhisperTranscriber(model, "cpu", "int8")
    )
    write_results(rows, args.output)
    print(summarize(rows))


if __name__ == "__main__":
    main()
