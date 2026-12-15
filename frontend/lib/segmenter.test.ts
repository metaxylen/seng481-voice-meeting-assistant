import { describe, expect, it } from "vitest";
import {
  createSegmenter,
  MAX_SEGMENT_MS,
  MAX_THRESHOLD,
  MIN_THRESHOLD,
  rmsOf,
  thresholdFromNoise,
  type SegmenterEvent,
} from "@/lib/segmenter";

const STEP = 50;

/** Feeds `ms` of constant `level`, starting at `from`; returns the events and the next time. */
function feed(seg: ReturnType<typeof createSegmenter>, level: number, ms: number, from: number) {
  const events: SegmenterEvent[] = [];
  let t = from;
  for (; t < from + ms; t += STEP) {
    const e = seg.push(level, t);
    if (e) events.push(e);
  }
  return { events, t };
}

function calibrated(noise = 0.004) {
  const seg = createSegmenter();
  const { t } = feed(seg, noise, 400, 0);
  return { seg, t };
}

describe("threshold calibration", () => {
  it("is unknown for the first 300 ms and never starts a segment meanwhile", () => {
    const seg = createSegmenter();
    const { events } = feed(seg, 0.5, 300 - STEP, 0);
    expect(events).toEqual([]);
    expect(seg.state()).toBe("calibrating");
    expect(seg.threshold()).toBeNull();
  });

  it("sets the threshold from the room noise, floored and capped", () => {
    expect(thresholdFromNoise([0.01, 0.01])).toBeCloseTo(0.025);
    expect(thresholdFromNoise([0, 0, 0])).toBe(MIN_THRESHOLD);
    expect(thresholdFromNoise([0.5])).toBe(MAX_THRESHOLD);
    expect(thresholdFromNoise([])).toBe(MIN_THRESHOLD);
  });

  it("keeps steady room noise from starting a segment", () => {
    const { seg, t } = calibrated(0.01);
    const { events } = feed(seg, 0.012, 5000, t);
    expect(events).toEqual([]);
    expect(seg.state()).toBe("idle");
  });
});

describe("segments", () => {
  it("starts on speech and ends after 800 ms of silence", () => {
    const { seg, t } = calibrated();
    const speech = feed(seg, 0.2, 1500, t);
    expect(speech.events).toEqual([{ type: "start", atMs: t }]);
    const quiet = feed(seg, 0.004, 1000, speech.t);
    expect(quiet.events).toHaveLength(1);
    const end = quiet.events[0];
    expect(end.type).toBe("end");
    // the last loud sample was one step before `speech.t`
    expect(end).toMatchObject({ speechMs: 1450, reason: "silence", atMs: speech.t - STEP + 800 });
  });

  it("keeps one segment through a short pause (under 800 ms)", () => {
    const { seg, t } = calibrated();
    let at = feed(seg, 0.2, 1000, t);
    at = feed(seg, 0.004, 600, at.t);
    const more = feed(seg, 0.2, 1000, at.t);
    expect(more.events).toEqual([]);
    expect(seg.state()).toBe("speaking");
  });

  it("splits two sentences separated by 1.5 s of silence", () => {
    const { seg, t } = calibrated();
    const events: SegmenterEvent[] = [];
    let at = { events: [] as SegmenterEvent[], t };
    for (const [level, ms] of [[0.2, 1500], [0.004, 1500], [0.2, 1500], [0.004, 1500]] as const) {
      at = feed(seg, level, ms, at.t);
      events.push(...at.events);
    }
    expect(events.map((e) => e.type)).toEqual(["start", "end", "start", "end"]);
  });

  it("drops speech shorter than 400 ms", () => {
    const { seg, t } = calibrated();
    const burst = feed(seg, 0.3, 200, t);
    const quiet = feed(seg, 0.004, 1000, burst.t);
    expect(quiet.events).toHaveLength(1);
    expect(quiet.events[0].type).toBe("discard");
    expect(seg.state()).toBe("idle");
  });

  it("keeps speech of 400 ms or more", () => {
    const { seg, t } = calibrated();
    const burst = feed(seg, 0.3, 450, t);
    const quiet = feed(seg, 0.004, 1000, burst.t);
    expect(quiet.events[0].type).toBe("end");
  });

  it("cuts a segment that never stops at the 28 s cap, then starts a new one", () => {
    const { seg, t } = calibrated();
    const run = feed(seg, 0.2, MAX_SEGMENT_MS + 1000, t);
    expect(run.events.map((e) => e.type)).toEqual(["start", "end", "start"]);
    expect(run.events[1]).toMatchObject({ type: "end", reason: "max" });
  });

  it("flush ends a segment in progress and ignores an idle one", () => {
    const { seg, t } = calibrated();
    expect(seg.flush(t)).toBeNull();
    const speech = feed(seg, 0.2, 1000, t);
    expect(seg.flush(speech.t)?.type).toBe("end");
    expect(seg.state()).toBe("idle");
  });

  it("flush drops a segment that is still too short", () => {
    const { seg, t } = calibrated();
    feed(seg, 0.2, 100, t);
    expect(seg.flush(t + 100)?.type).toBe("discard");
  });
});

describe("rmsOf", () => {
  it("is 0 for silence and for no samples", () => {
    expect(rmsOf([0, 0, 0, 0])).toBe(0);
    expect(rmsOf([])).toBe(0);
  });

  it("is the amplitude of a square wave and amplitude/sqrt(2) of a sine", () => {
    expect(rmsOf([0.5, -0.5, 0.5, -0.5])).toBeCloseTo(0.5);
    const sine = Array.from({ length: 1000 }, (_, i) => 0.4 * Math.sin((2 * Math.PI * i) / 100));
    expect(rmsOf(sine)).toBeCloseTo(0.4 / Math.SQRT2, 3);
  });
});
