"""T-40 / T-44: load test with a room full of viewers (the lecture hall).

Opens one stage, two speakers (``tr`` and ``en``) and N viewer WebSockets spread over three
languages against a RUNNING backend, then measures

1. delivery: every viewer gets every caption, once, in its own language, and how far apart the
   first and the last viewer receive the same caption (the spread);
2. the audience counter: how many ``audience`` messages the burst of joins made, and that the
   last one says N;
3. reactions: every viewer taps at a steady rate; how many reactions per second the stage
   received, the batch interval, and that none got lost;
4. errors: any ``error`` message or unexpected close.

Mock models are enough for the load part (what is measured is the cost of the viewers, not of
Whisper), so start the backend as

    MOCK_MODELS=1 SUPPORTED_LANGUAGES=tr,en,de uvicorn app.main:app --port 8000

and run ``python -m eval.run_load --url ws://localhost:8000/ws --viewers 80``. Pass ``--wav-tr`` and
``--wav-en`` to send real recordings when the backend runs real models. Exit code 0 means every check passed.
"""

import argparse
import asyncio
import base64
import contextlib
import json
import platform
import random
import statistics
import sys
import time
import uuid
from dataclasses import dataclass, field
from itertools import pairwise
from pathlib import Path

from websockets.asyncio.client import connect

EMOJIS = ["👏", "😂", "😮", "❤️", "🔥"]
# 52 / 23 / 5 for 80 viewers: the example split of the stage counter.
LANGUAGE_SHARES = (("tr", 0.65), ("en", 0.29), ("de", 0.06))


def language_plan(count: int) -> list[str]:
    """`count` viewer languages in the 65 / 29 / 6 percent split (52 / 23 / 5 for 80)."""
    plan: list[str] = []
    for code, share in LANGUAGE_SHARES:
        plan += [code] * round(count * share)
    plan += ["tr"] * (count - len(plan))
    return plan[:count]


@dataclass
class Viewer:
    index: int
    language: str
    ws: object | None = None
    arrivals: dict[str, list[float]] = field(default_factory=dict)  # utterance -> times
    wrong_language: int = 0
    errors: list[str] = field(default_factory=list)
    audience_messages: int = 0
    last_audience: dict | None = None

    async def run(self, url: str, room: str, joined: asyncio.Event, delay: float = 0.0) -> None:
        try:
            await asyncio.sleep(delay)  # people scan the code one after another
            async with connect(url, max_size=2**23) as ws:
                self.ws = ws
                await ws.send(
                    json.dumps(
                        {
                            "type": "join",
                            "room_id": room,
                            "name": f"Guest {self.index}",
                            "language": self.language,
                            "viewer": True,
                        }
                    )
                )
                async for raw in ws:
                    now = time.perf_counter()
                    msg = json.loads(raw)
                    kind = msg["type"]
                    if kind == "joined":
                        joined.set()
                    elif kind == "translation":
                        if msg["target_language"] != self.language:
                            self.wrong_language += 1
                        self.arrivals.setdefault(msg["utterance_id"], []).append(now)
                    elif kind == "audience":
                        self.audience_messages += 1
                        self.last_audience = msg
                    elif kind == "error":
                        self.errors.append(f"{msg['code']}: {msg['message']}")
                        joined.set()
        except Exception as exc:  # noqa: BLE001 - counted as an error in the report
            self.errors.append(f"connection: {exc!r}")
            joined.set()


@dataclass
class Stage:
    captions: dict[str, set[str]] = field(default_factory=dict)  # utterance -> languages
    audience_times: list[float] = field(default_factory=list)
    audience_last: dict | None = None
    reaction_times: list[float] = field(default_factory=list)
    reaction_total: int = 0
    errors: list[str] = field(default_factory=list)

    async def run(self, url: str, room: str, joined: asyncio.Event) -> None:
        try:
            async with connect(url, max_size=2**23) as ws:
                await ws.send(
                    json.dumps(
                        {"type": "join", "room_id": room, "name": "Stage", "language": "en", "stage": True}
                    )
                )
                async for raw in ws:
                    now = time.perf_counter()
                    msg = json.loads(raw)
                    kind = msg["type"]
                    if kind == "joined":
                        joined.set()
                    elif kind == "translation":
                        self.captions.setdefault(msg["utterance_id"], set()).add(msg["target_language"])
                    elif kind == "audience":
                        self.audience_times.append(now)
                        self.audience_last = msg
                    elif kind == "reaction":
                        self.reaction_times.append(now)
                        self.reaction_total += sum(msg["counts"].values())
                    elif kind == "error":
                        self.errors.append(f"{msg['code']}: {msg['message']}")
                        joined.set()
        except Exception as exc:  # noqa: BLE001
            self.errors.append(f"connection: {exc!r}")
            joined.set()


async def open_speaker(url: str, room: str, name: str, language: str):
    """A speaker socket that only listens for errors."""
    ws = await connect(url, max_size=2**23)
    await ws.send(json.dumps({"type": "join", "room_id": room, "name": name, "language": language}))
    errors: list[str] = []

    async def drain() -> None:
        with contextlib.suppress(Exception):  # the socket is closed at the end of the run
            async for raw in ws:
                msg = json.loads(raw)
                if msg["type"] == "error":
                    errors.append(f"{msg['code']}: {msg['message']}")

    return ws, asyncio.create_task(drain()), errors


async def run(args: argparse.Namespace) -> dict:
    room = f"load-{uuid.uuid4().hex[:8]}"
    viewers = [Viewer(i, lang) for i, lang in enumerate(language_plan(args.viewers))]
    # Real recordings for a backend with real models; otherwise mock audio bytes.
    audio = {
        "tr": Path(args.wav_tr).read_bytes() if args.wav_tr else b"hello",
        "en": Path(args.wav_en).read_bytes() if args.wav_en else b"hello",
    }
    mime = "audio/wav" if (args.wav_tr or args.wav_en) else "audio/webm"

    stage = Stage()
    stage_joined = asyncio.Event()
    stage_job = asyncio.create_task(stage.run(args.url, room, stage_joined))
    await stage_joined.wait()
    speakers = {
        "tr": await open_speaker(args.url, room, "Serenay", "tr"),
        "en": await open_speaker(args.url, room, "Mark", "en"),
    }

    # 1. everyone scans the QR code at once
    flags = [asyncio.Event() for _ in viewers]
    join_start = time.perf_counter()
    jobs = [
        asyncio.create_task(v.run(args.url, room, f, random.uniform(0, args.join_spread)))
        for v, f in zip(viewers, flags, strict=True)
    ]
    await asyncio.gather(*(f.wait() for f in flags))
    join_seconds = time.perf_counter() - join_start
    await asyncio.sleep(1.2)  # the last audience message leaves after the 500 ms throttle

    # 2. captions: the two speakers take turns
    sent: dict[str, float] = {}
    for n in range(args.utterances):
        speaker_language = "tr" if n % 2 == 0 else "en"
        ws = speakers[speaker_language][0]
        utterance_id = str(uuid.uuid4())
        sent[utterance_id] = time.perf_counter()
        await ws.send(
            json.dumps(
                {
                    "type": "utterance",
                    "utterance_id": utterance_id,
                    "mime_type": mime,
                    "audio_b64": base64.b64encode(audio[speaker_language]).decode(),
                    "duration_ms": 3000,
                }
            )
        )
        deadline = time.perf_counter() + args.timeout
        while time.perf_counter() < deadline:
            # The speaker's own language has no viewers of its own only when nobody reads it;
            # every viewer must have the caption.
            if all(utterance_id in v.arrivals for v in viewers) and utterance_id in stage.captions:
                break
            await asyncio.sleep(0.01)
        await asyncio.sleep(0.15)

    # 3. reactions: each viewer taps once every `period` seconds for `reaction_seconds`
    period = args.viewers / args.reactions_per_second
    reactions_sent = 0
    reaction_start = time.perf_counter()
    reaction_end = reaction_start + args.reaction_seconds

    async def tap_loop(viewer: Viewer) -> None:
        nonlocal reactions_sent
        await asyncio.sleep(period * viewer.index / max(1, args.viewers))  # spread the phases
        i = 0
        while time.perf_counter() < reaction_end and viewer.ws is not None:
            await viewer.ws.send(json.dumps({"type": "react", "emoji": EMOJIS[(viewer.index + i) % 5]}))
            reactions_sent += 1
            i += 1
            await asyncio.sleep(period)

    await asyncio.gather(*(tap_loop(v) for v in viewers))
    await asyncio.sleep(0.6)  # the last 250 ms batch

    main_total = stage.reaction_total
    main_batches = len(stage.reaction_times)
    main_last = stage.reaction_times[-1] if stage.reaction_times else reaction_start

    # 4. one noisy phone: the server must drop what is over 5 per second
    noisy = viewers[0]
    before = stage.reaction_total
    for _ in range(40):
        await noisy.ws.send(json.dumps({"type": "react", "emoji": "🔥"}))
    await asyncio.sleep(0.8)
    noisy_accepted = stage.reaction_total - before

    reaction_stats = (reactions_sent, main_total, main_batches, main_last - reaction_start)
    result = summarize(args, viewers, sent, stage, speakers, join_seconds, reaction_stats,
                       noisy_accepted)

    for ws, task, _ in speakers.values():
        await ws.close()
        task.cancel()
    for v in viewers:
        if v.ws is not None:
            await v.ws.close()
    stage_job.cancel()
    await asyncio.wait_for(asyncio.gather(*jobs, stage_job, return_exceptions=True), 10)
    return result


def summarize(args, viewers, sent, stage, speakers, join_seconds, reaction_stats,
              noisy_accepted) -> dict:
    reactions_sent, main_total, main_batches, reaction_window = reaction_stats
    spreads_ms: list[float] = []
    first_ms: list[float] = []
    last_ms: list[float] = []
    missing = duplicates = 0
    for utterance_id, t_sent in sent.items():
        times = []
        for v in viewers:
            got = v.arrivals.get(utterance_id, [])
            if not got:
                missing += 1
            if len(got) > 1:
                duplicates += len(got) - 1
            times += got[:1]
        if times:
            spreads_ms.append((max(times) - min(times)) * 1000)
            first_ms.append((min(times) - t_sent) * 1000)
            last_ms.append((max(times) - t_sent) * 1000)
    audience_msgs = [v.audience_messages for v in viewers]
    # The first message is the direct one a joiner gets right after `joined`; the throttle applies
    # to the room broadcasts after it.
    broadcasts = stage.audience_times[1:]
    join_rate = [b - a for a, b in pairwise(broadcasts)]
    batch_gaps = [(b - a) * 1000 for a, b in pairwise(stage.reaction_times)]
    errors = (
        [e for v in viewers for e in v.errors]
        + stage.errors
        + [e for *_, errs in speakers.values() for e in errs]
    )
    final = stage.audience_last or {}
    stage_languages_ok = all(len(langs) >= 1 for langs in stage.captions.values())
    return {
        "viewers": len(viewers),
        "by_language": {c: sum(1 for v in viewers if v.language == c) for c in ("tr", "en", "de")},
        "utterances": len(sent),
        "join_spread_seconds": args.join_spread,
        "join_seconds": round(join_seconds, 2),
        "captions": {
            "missing": missing,
            "duplicates": duplicates,
            "wrong_language": sum(v.wrong_language for v in viewers),
            "spread_ms_median": round(statistics.median(spreads_ms), 1) if spreads_ms else None,
            "spread_ms_max": round(max(spreads_ms), 1) if spreads_ms else None,
            "send_to_first_ms_median": round(statistics.median(first_ms), 1) if first_ms else None,
            "send_to_last_ms_median": round(statistics.median(last_ms), 1) if last_ms else None,
            "send_to_last_ms_max": round(max(last_ms), 1) if last_ms else None,
            "stage_got_all": len(stage.captions) == len(sent) and stage_languages_ok,
        },
        "audience": {
            "messages_to_stage": len(stage.audience_times),
            "broadcasts": len(broadcasts),
            "min_gap_ms": round(min(join_rate) * 1000, 1) if join_rate else None,
            "final_total": final.get("total"),
            "final_by_language": final.get("by_language"),
            "viewer_messages_max": max(audience_msgs) if audience_msgs else 0,
        },
        "reactions": {
            "sent": reactions_sent,
            "received_by_stage": main_total,
            "per_second_sent": round(reactions_sent / args.reaction_seconds, 1),
            "per_second_received": round(main_total / reaction_window, 1) if reaction_window else 0,
            "batches": main_batches,
            "batch_gap_ms_median": round(statistics.median(batch_gaps), 1) if batch_gaps else None,
            "batch_gap_ms_min": round(min(batch_gaps), 1) if batch_gaps else None,
            "noisy_phone_40_taps_accepted": noisy_accepted,
        },
        "errors": errors,
        "machine": f"{platform.machine()} {platform.system()} Python {platform.python_version()}",
    }


def verdict(result: dict, expected_viewers: int) -> list[str]:
    """The list of failed checks (empty = pass)."""
    failed = []
    c, a, r = result["captions"], result["audience"], result["reactions"]
    if c["missing"] or c["duplicates"] or c["wrong_language"]:
        failed.append("captions: a viewer missed, doubled or got the wrong language")
    if not c["stage_got_all"]:
        failed.append("captions: the stage missed a caption")
    if c["spread_ms_max"] is not None and c["spread_ms_max"] > 1000:
        failed.append("captions: spread between first and last viewer is over 1 s")
    if a["final_total"] != expected_viewers:
        failed.append("audience: the last audience message does not say the viewer count")
    if a["min_gap_ms"] is not None and a["min_gap_ms"] < 450:
        failed.append("audience: messages came faster than every 500 ms")
    if r["received_by_stage"] < r["sent"]:
        failed.append("reactions: the stage received fewer reactions than were sent")
    if r["noisy_phone_40_taps_accepted"] > 6:
        failed.append("reactions: the per-sender limit did not hold")
    if result["errors"]:
        failed.append(f"errors: {len(result['errors'])} (first: {result['errors'][0]})")
    return failed


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    parser.add_argument("--url", default="ws://localhost:8000/ws")
    parser.add_argument("--viewers", type=int, default=80)
    parser.add_argument("--utterances", type=int, default=6)
    parser.add_argument("--join-spread", type=float, default=5.0, help="seconds over which the viewers join")
    parser.add_argument("--reactions-per-second", type=float, default=80.0)
    parser.add_argument("--reaction-seconds", type=float, default=10.0)
    parser.add_argument("--timeout", type=float, default=30.0, help="seconds to wait for one caption")
    parser.add_argument("--wav-tr", help="Turkish recording for the tr speaker (real models)")
    parser.add_argument("--wav-en", help="English recording for the en speaker (real models)")
    parser.add_argument("--output", help="write the numbers as JSON to this file")
    args = parser.parse_args()

    result = asyncio.run(run(args))
    failed = verdict(result, args.viewers)
    result["failed_checks"] = failed
    print(json.dumps(result, indent=2, ensure_ascii=False))
    if args.output:
        Path(args.output).write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print("PASS" if not failed else "FAIL: " + "; ".join(failed))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
