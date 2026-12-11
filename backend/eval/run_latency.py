"""T-28: end-to-end latency through the real pipeline.

For each Whisper size the app runs in-process with the real models. Two clients join one room
(``tr`` and ``en``); every clip is sent as an ``utterance`` by the speaker of its language and
the ``timings_ms`` of the ``translation`` the other client receives are collected. ``total`` is
measured by the server from "utterance received" to "all translations built", the number
DESIGN.md section 9 targets.
"""

import argparse
import base64
import csv
import os
import platform
import subprocess
import time
import wave
from datetime import date
from pathlib import Path

from fastapi.testclient import TestClient
from starlette.testclient import WebSocketTestSession

from app.config import Settings
from app.main import create_app
from eval.metrics import summarize_latencies
from eval.run_wer import Clip, load_references, mime_type_for

EVAL_DIR = Path(__file__).resolve().parent
DEFAULT_DATA_PATH = EVAL_DIR / "data" / "wer" / "references.csv"
DEFAULT_OUTPUT_PATH = EVAL_DIR / "results" / "latency.csv"

# DESIGN.md section 9: p50 of timings_ms.total for a 3 to 5 second utterance.
TARGET_P50_MS = 3000

FIELDNAMES = ["model", "n", "mean_ms", "p50_ms", "p90_ms", "max_ms", "stt_mean_ms", "translate_mean_ms"]

# The two clients of the measurement room: the speaker language of a clip is the clip's
# language, the other client listens.
LANGUAGES = ("tr", "en")

Timing = dict[str, int]


class PipelineError(RuntimeError):
    """The server answered an utterance with an error message instead of a translation."""


def _receive_until(ws: WebSocketTestSession, wanted: str) -> dict:
    """Read messages (skipping participant updates) until one of type ``wanted`` arrives."""
    while True:
        message = ws.receive_json()
        if message["type"] == wanted:
            return message
        if message["type"] == "error":
            raise PipelineError(f"{message.get('code')}: {message.get('message')}")


def _join(ws: WebSocketTestSession, name: str, language: str) -> None:
    ws.send_json({"type": "join", "room_id": "latency", "name": name, "language": language})
    _receive_until(ws, "joined")


def _duration_ms(path: Path) -> int:
    """Length of a WAV clip in ms; other formats get a neutral 1000 ms (only a size check)."""
    try:
        with wave.open(str(path), "rb") as w:
            return max(1, int(w.getnframes() / w.getframerate() * 1000))
    except (wave.Error, EOFError):
        return 1000


def send_clip(
    speaker: WebSocketTestSession,
    listener: WebSocketTestSession,
    clip: Clip,
    utterance_id: str,
) -> Timing:
    """Send one clip and return the ``timings_ms`` the listener received for it."""
    _, _, _, path = clip
    speaker.send_json(
        {
            "type": "utterance",
            "utterance_id": utterance_id,
            "mime_type": mime_type_for(path),
            "audio_b64": base64.b64encode(path.read_bytes()).decode(),
            "duration_ms": _duration_ms(path),
        }
    )
    # The speaker's own transcript comes first (or an error, which ends the wait here
    # because the listener would never get a translation).
    _receive_until(speaker, "transcript")
    translation = _receive_until(listener, "translation")
    timings = translation["timings_ms"]
    return {key: int(timings[key]) for key in ("stt", "translate", "total")}


def measure_model(settings: Settings, clips: list[Clip], runs: int) -> list[Timing]:
    """Run every clip ``runs`` times through the app and return one timing per utterance.

    One uncounted warm-up utterance per language direction loads Whisper and NLLB first, so
    model loading is not part of the numbers.
    """
    timings: list[Timing] = []
    # The context manager keeps both sockets on one event loop, as under uvicorn.
    with (
        TestClient(create_app(settings)) as client,
        client.websocket_connect("/ws") as ws_tr,
        client.websocket_connect("/ws") as ws_en,
    ):
        sockets = {"tr": ws_tr, "en": ws_en}
        _join(ws_tr, "Speaker TR", "tr")
        _join(ws_en, "Speaker EN", "en")
        counter = 0

        def send(clip: Clip) -> Timing:
            nonlocal counter
            counter += 1
            language = clip[1]
            listener = sockets["en" if language == "tr" else "tr"]
            return send_clip(sockets[language], listener, clip, f"lat-{counter}")

        for language in LANGUAGES:
            warm = next((clip for clip in clips if clip[1] == language), None)
            if warm is not None:
                send(warm)  # not counted

        for _ in range(runs):
            for clip in clips:
                timings.append(send(clip))
    return timings


def build_row(model: str, timings: list[Timing]) -> dict[str, object]:
    """Aggregate the per-utterance timings of one model into one result row."""
    total = summarize_latencies([t["total"] for t in timings])
    stt = summarize_latencies([t["stt"] for t in timings])
    translate = summarize_latencies([t["translate"] for t in timings])
    return {
        "model": model,
        "n": int(total["n"]),
        "mean_ms": round(total["mean"]),
        "p50_ms": round(total["p50"]),
        "p90_ms": round(total["p90"]),
        "max_ms": round(total["max"]),
        "stt_mean_ms": round(stt["mean"]),
        "translate_mean_ms": round(translate["mean"]),
    }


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


def format_target_line(rows: list[dict[str, object]]) -> str:
    parts = []
    for row in rows:
        p50 = int(row["p50_ms"])  # type: ignore[call-overload]
        verdict = "MET" if p50 <= TARGET_P50_MS else "MISSED"
        parts.append(f"{row['model']}: p50 {p50} ms -> {verdict}")
    return f"Target p50 total <= {TARGET_P50_MS} ms (DESIGN.md section 9): " + "; ".join(parts)


def describe_machine() -> str:
    cpu = platform.processor() or platform.machine()
    if platform.system() == "Darwin":
        try:
            cpu = subprocess.run(
                ["sysctl", "-n", "machdep.cpu.brand_string"],
                capture_output=True,
                text=True,
                check=True,
            ).stdout.strip()
        except (OSError, subprocess.CalledProcessError):
            pass
    ram_gb = os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") / 1024**3
    return (
        f"CPU {cpu} ({os.cpu_count()} logical cores), RAM {ram_gb:.0f} GB, "
        f"{platform.system()} {platform.release()}, Python {platform.python_version()}"
    )


def write_machine_notes(
    path: Path,
    rows: list[dict[str, object]],
    args: argparse.Namespace,
    load_before: tuple[float, float, float],
    load_after: tuple[float, float, float],
    audio_seconds: float,
    n_clips: int,
) -> None:
    """Sidecar file next to the CSV: the CSV stays plain for T-29, the context lives here."""
    def fmt(values: tuple[float, float, float]) -> str:
        return ", ".join(f"{v:.2f}" for v in values)

    settings_line = (
        f"- Settings: Whisper {', '.join(args.models)} (cpu, int8), NLLB-200 600M (cpu), "
        "MODEL_CONCURRENCY=1, TTS off, real models (MOCK_MODELS off)"
    )
    clips_line = (
        f"- Clips: {n_clips} from data/wer/ ({audio_seconds / n_clips:.1f} s of audio per clip "
        f"on average), {args.runs} runs each, so n = {n_clips * args.runs} per model; one "
        "uncounted warm-up utterance per language direction"
    )
    lines = [
        "# Latency measurement notes",
        "",
        f"- Date: {date.today().isoformat()}",
        f"- Machine: {describe_machine()}",
        settings_line,
        clips_line,
        f"- CPU load average (1, 5, 15 min) before the run: {fmt(load_before)}; after: {fmt(load_after)}",
    ]
    if args.note:
        lines.append(f"- Note: {args.note}")
    lines += [
        "- Measured: server-side timings_ms (stt, translate, total) of the translation message.",
        (
            "- Not measured: browser recording, network, WebSocket transfer, text-to-speech, "
            "Gemini summary (no API keys)."
        ),
        "",
        summarize(rows),
        "",
        format_target_line(rows),
        "",
    ]
    path.write_text("\n".join(lines), encoding="utf-8")


def total_audio_seconds(clips: list[Clip]) -> float:
    return sum(_duration_ms(clip[3]) for clip in clips) / 1000


def main() -> None:
    parser = argparse.ArgumentParser(description="Measure end-to-end pipeline latency.")
    parser.add_argument("--models", nargs="+", default=["base", "small"])
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument("--data", type=Path, default=DEFAULT_DATA_PATH)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT_PATH)
    parser.add_argument("--note", default="", help="free text for the notes file (for example load)")
    args = parser.parse_args()

    clips = load_references(args.data)
    load_before = os.getloadavg()
    rows: list[dict[str, object]] = []
    for model in args.models:
        settings = Settings(
            mock_models=False,
            whisper_backend="faster-whisper",
            whisper_model=model,
            whisper_device="cpu",
            whisper_compute_type="int8",
            translator_backend="nllb",
            model_concurrency=1,
            tts_backend="off",
        )
        started = time.perf_counter()
        timings = measure_model(settings, clips, args.runs)
        print(f"{model}: {len(timings)} utterances in {time.perf_counter() - started:.0f} s")
        rows.append(build_row(model, timings))
    write_results(rows, args.output)
    write_machine_notes(
        args.output.with_suffix(".md"),
        rows,
        args,
        load_before,
        os.getloadavg(),
        total_audio_seconds(clips),
        len(clips),
    )
    print(summarize(rows))
    print(format_target_line(rows))


if __name__ == "__main__":
    main()
