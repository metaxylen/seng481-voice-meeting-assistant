"""Rebuild the audio of the saved demo meeting (app/demo/recording.json).

Run by hand, never at server start:

    cd backend && source .venv/bin/activate
    python scripts/build_demo_recording.py            # only missing files
    python scripts/build_demo_recording.py --force    # everything again

The script text and the translations of each turn live in recording.json (written and checked by
hand). This script renders, for every turn and every language of its texts, an ElevenLabs clip
(multilingual model) in the speaker's own voice (`voice_id` in recording.json): the original
line in the speaker's language (audio/NN_orig.mp3, played to listeners who read that language)
and the dubbing in each other language (audio/NN_<lang>.mp3). Needs ELEVENLABS_API_KEY in
backend/.env and ffmpeg; costs one ElevenLabs character per character of text. The length of each
original clip is written back to recording.json as duration_s.
"""

import argparse
import json
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.config import get_settings
from app.tts import ElevenLabsSynthesizer

DEMO = ROOT / "app" / "demo"
RECORDING = DEMO / "recording.json"
AUDIO = DEMO / "audio"
MODEL_ID = "eleven_multilingual_v2"  # natural in all five languages; flash sounds flatter


def to_mp3(src: Path, dst: Path) -> None:
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", str(src), "-ac", "1", "-ar", "24000",
         "-c:a", "libmp3lame", "-b:a", "48k", str(dst)],
        check=True,
    )


def duration(path: Path) -> float:
    out = subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)]
    )
    return round(float(out.decode().strip()), 2)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()
    data = json.loads(RECORDING.read_text(encoding="utf-8"))
    speakers = {s["name"]: s for s in data["speakers"]}
    settings = get_settings()
    synth = ElevenLabsSynthesizer(
        settings.elevenlabs_api_key, settings.elevenlabs_voice_id, MODEL_ID
    )
    AUDIO.mkdir(exist_ok=True)
    chars = 0
    for i, turn in enumerate(data["turns"]):
        speaker = speakers[turn["speaker"]]
        for lang, text in turn["texts"].items():
            kind = "orig" if lang == turn["language"] else lang
            out = AUDIO / f"{i:02d}_{kind}.mp3"
            if args.force or not out.exists():
                with tempfile.TemporaryDirectory() as tmp:
                    raw = Path(tmp) / "raw.mp3"
                    raw.write_bytes(synth.synthesize(text, lang, speaker["voice_id"]))
                    to_mp3(raw, out)
                chars += len(text)
                print(f"rendered {out.name} ({len(text)} chars)")
        turn["duration_s"] = duration(AUDIO / f"{i:02d}_orig.mp3")
        # Length of every clip a listener may hear, so the replay can wait for it to finish.
        turn["audio_s"] = {
            ("orig" if lang == turn["language"] else lang): duration(
                AUDIO / f"{i:02d}_{'orig' if lang == turn['language'] else lang}.mp3"
            )
            for lang in turn["texts"]
        }
    RECORDING.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"done, {chars} ElevenLabs characters used")


if __name__ == "__main__":
    main()
