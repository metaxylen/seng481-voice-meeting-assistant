"""Generate a synthetic WER test set with macOS text-to-speech.

Reads eval/data/wer/references.csv and writes one 16 kHz mono WAV per row into
eval/data/wer/ (the folder .gitignore keeps free of audio). The clips are machine
voices, NOT human recordings: they let `python -m eval.run_wer` run end to end before
the team has recorded the real set (see eval/data/wer/README.md).

macOS only (needs the `say` and `afconvert` commands). Usage:
    python -m eval.make_synthetic_wer_set
"""

import argparse
import csv
import subprocess
import tempfile
from pathlib import Path

EVAL_DIR = Path(__file__).resolve().parent
DEFAULT_DATA_DIR = EVAL_DIR / "data" / "wer"

# One Turkish voice exists on macOS (Yelda); English clips rotate through several voices.
VOICES = {
    "tr": ["Yelda"],
    "en": ["Samantha", "Daniel", "Karen", "Moira"],
}


def voice_for(language: str, index: int) -> str:
    voices = VOICES[language]
    return voices[index % len(voices)]


def synthesize(text: str, voice: str, output_path: Path) -> None:
    with tempfile.TemporaryDirectory() as tmp:
        aiff_path = Path(tmp) / "clip.aiff"
        subprocess.run(["say", "-v", voice, "-o", str(aiff_path), text], check=True)
        subprocess.run(
            [
                "afconvert",
                "-f",
                "WAVE",
                "-d",
                "LEI16@16000",
                "-c",
                "1",
                str(aiff_path),
                str(output_path),
            ],
            check=True,
        )


def main() -> None:
    parser = argparse.ArgumentParser(description="Create synthetic WER clips with macOS `say`.")
    parser.add_argument("--data-dir", type=Path, default=DEFAULT_DATA_DIR)
    args = parser.parse_args()

    with (args.data_dir / "references.csv").open("r", encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))

    counters: dict[str, int] = {}
    for row in rows:
        language = row["language"]
        index = counters.get(language, 0)
        counters[language] = index + 1
        voice = voice_for(language, index)
        output_path = args.data_dir / row["file"]
        synthesize(row["reference"], voice, output_path)
        print(f"{row['file']}: {voice}")


if __name__ == "__main__":
    main()
