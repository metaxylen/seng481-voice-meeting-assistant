import { describe, expect, it } from "vitest";
import type { SpeakerActivity } from "@/lib/roomState";
import type { StageCaption } from "@/lib/stage";
import {
  FEATURE_AFTERGLOW_MS,
  FEATURE_MIN_DWELL_MS,
  FEATURE_SPEAK_DEBOUNCE_MS,
  pickFeatured,
  type FeatureInput,
} from "@/lib/stageVideo";

const speaker = (id: string, since: number, phase: SpeakerActivity["phase"] = "speaking"): SpeakerActivity => ({
  participantId: id,
  name: id.toUpperCase(),
  phase,
  since,
});

const caption = (speakerId: string | undefined, receivedAt: number): StageCaption => ({
  id: `u-${speakerId}-${receivedAt}`,
  speakerId,
  speakerName: "Someone",
  ts: 0,
  receivedAt,
  sourceLanguage: "en",
  texts: { en: "Hello." },
});

/** Everyone in `p_a p_b p_c` has a camera and a video, nobody speaks, nothing featured. */
function input(over: Partial<FeatureInput> = {}): FeatureInput {
  return {
    speakers: [],
    captions: [],
    camerasOn: ["p_a", "p_b", "p_c"],
    hasStream: () => true,
    current: null,
    currentSince: 0,
    pending: null,
    now: 100_000,
    ...over,
  };
}

describe("constants", () => {
  it("are the numbers of the plan", () => {
    expect(FEATURE_MIN_DWELL_MS).toBe(1500);
    expect(FEATURE_SPEAK_DEBOUNCE_MS).toBe(350);
    expect(FEATURE_AFTERGLOW_MS).toBe(6000);
  });
});

describe("who is featured", () => {
  it("features the person speaking now", () => {
    const r = pickFeatured(input({ speakers: [speaker("p_b", 99_000)] }));
    expect(r).toEqual({ id: "p_b", reason: "speaking", pending: null });
  });

  it("with two speaking, the one who started later wins", () => {
    const r = pickFeatured(input({ speakers: [speaker("p_a", 98_000), speaker("p_c", 99_500)] }));
    expect(r.id).toBe("p_c");
    expect(r.reason).toBe("speaking");
  });

  it("skips a speaker without a stream", () => {
    const r = pickFeatured(
      input({
        speakers: [speaker("p_a", 98_000), speaker("p_c", 99_500)],
        hasStream: (id) => id !== "p_c",
      }),
    );
    expect(r.id).toBe("p_a");
  });

  it("ignores someone who finished speaking and waits for the caption", () => {
    const r = pickFeatured(input({ speakers: [speaker("p_b", 99_000, "finishing")] }));
    expect(r.id).toBe("p_a"); // falls through to the first camera
    expect(r.reason).toBe("first_camera");
  });

  it("features the author of the latest caption for 6 seconds, and not after", () => {
    const captions = [caption("p_a", 90_000), caption("p_c", 96_000)];
    const during = pickFeatured(input({ captions, now: 96_000 + FEATURE_AFTERGLOW_MS - 1 }));
    expect(during).toEqual({ id: "p_c", reason: "last_caption", pending: null });
    const after = pickFeatured(input({ captions, now: 96_000 + FEATURE_AFTERGLOW_MS }));
    expect(after.reason).toBe("first_camera");
    expect(after.id).toBe("p_a");
  });

  it("an older caption does not count, only the latest one", () => {
    const r = pickFeatured(input({ captions: [caption("p_c", 99_000), caption("p_b", 99_500)] }));
    expect(r.id).toBe("p_b");
  });

  it("a caption without a speaker id (an older message) is ignored", () => {
    const r = pickFeatured(input({ captions: [caption(undefined, 99_900)] }));
    expect(r.reason).toBe("first_camera");
  });

  it("keeps the current person when nobody speaks", () => {
    const r = pickFeatured(input({ current: "p_b", currentSince: 50_000 }));
    expect(r).toEqual({ id: "p_b", reason: "kept", pending: null });
  });

  it("falls back to the first camera that has a stream", () => {
    const r = pickFeatured(input({ hasStream: (id) => id !== "p_a" }));
    expect(r).toEqual({ id: "p_b", reason: "first_camera", pending: null });
  });

  it("features nobody when no stream exists", () => {
    const r = pickFeatured(input({ hasStream: () => false, speakers: [speaker("p_a", 99_000)] }));
    expect(r).toEqual({ id: null, reason: "none", pending: null });
  });

  it("never features an id that is not in camerasOn, even with a stream", () => {
    const r = pickFeatured(
      input({
        camerasOn: ["p_a"],
        speakers: [speaker("p_z", 99_000)],
        captions: [caption("p_z", 99_900)],
        current: "p_z",
      }),
    );
    expect(r.id).toBe("p_a");
  });
});

describe("anti-flicker", () => {
  it("a new speaker waits 350 ms: pending is set and the current person stays", () => {
    const r = pickFeatured(
      input({ current: "p_a", currentSince: 50_000, speakers: [speaker("p_b", 99_900)], now: 100_000 }),
    );
    expect(r.id).toBe("p_a");
    expect(r.reason).toBe("kept");
    expect(r.pending).toEqual({ id: "p_b", since: 99_900 });
  });

  it("replaces the current person once the newcomer has been speaking for 350 ms", () => {
    const base = { current: "p_a", currentSince: 50_000, speakers: [speaker("p_b", 99_900)] };
    const early = pickFeatured(input({ ...base, now: 99_900 + FEATURE_SPEAK_DEBOUNCE_MS - 1 }));
    expect(early.id).toBe("p_a");
    const pending = { id: "p_b", since: 99_900 };
    const late = pickFeatured(input({ ...base, pending, now: 99_900 + FEATURE_SPEAK_DEBOUNCE_MS }));
    expect(late).toEqual({ id: "p_b", reason: "speaking", pending: null });
  });

  it("a newcomer who stops within 350 ms never replaces the current person", () => {
    const first = pickFeatured(
      input({ current: "p_a", currentSince: 50_000, speakers: [speaker("p_b", 99_900)], now: 100_000 }),
    );
    const gone = pickFeatured(
      input({
        current: "p_a",
        currentSince: 50_000,
        speakers: [speaker("p_b", 99_900, "finishing")],
        pending: first.pending,
        now: 100_100,
      }),
    );
    expect(gone.id).toBe("p_a");
    expect(gone.pending).toBeNull();
    const much = pickFeatured(
      input({ current: "p_a", currentSince: 50_000, speakers: [], pending: first.pending, now: 105_000 }),
    );
    expect(much.id).toBe("p_a");
  });

  it("the current person stays at least 1500 ms even when someone else speaks", () => {
    const base = { current: "p_a", currentSince: 99_000, speakers: [speaker("p_b", 98_000)] };
    const early = pickFeatured(input({ ...base, now: 99_000 + FEATURE_MIN_DWELL_MS - 1 }));
    expect(early.id).toBe("p_a");
    expect(early.pending).toEqual({ id: "p_b", since: 98_000 });
    const late = pickFeatured(input({ ...base, now: 99_000 + FEATURE_MIN_DWELL_MS }));
    expect(late.id).toBe("p_b");
  });

  it("a speaker from before the current one started does not wait the debounce again", () => {
    const r = pickFeatured(
      input({ current: "p_a", currentSince: 10_000, speakers: [speaker("p_b", 20_000)], now: 100_000 }),
    );
    expect(r.id).toBe("p_b");
  });

  it("when the pending person is replaced by a later speaker, the wait starts over for the new one", () => {
    const r = pickFeatured(
      input({
        current: "p_a",
        currentSince: 50_000,
        speakers: [speaker("p_b", 99_000), speaker("p_c", 99_900)],
        pending: { id: "p_b", since: 99_000 },
        now: 100_000,
      }),
    );
    expect(r.id).toBe("p_a");
    expect(r.pending).toEqual({ id: "p_c", since: 99_900 });
  });

  it("the caption author replaces the current person after the dwell, without the 350 ms wait", () => {
    const captions = [caption("p_c", 99_900)];
    const held = pickFeatured(input({ captions, current: "p_a", currentSince: 99_000, now: 100_000 }));
    expect(held.id).toBe("p_a");
    const taken = pickFeatured(input({ captions, current: "p_a", currentSince: 98_000, now: 100_000 }));
    expect(taken.id).toBe("p_c");
    expect(taken.reason).toBe("last_caption");
  });

  it("when the current stream vanishes the switch is immediate and ignores both timers", () => {
    const r = pickFeatured(
      input({
        current: "p_a",
        currentSince: 99_999,
        hasStream: (id) => id !== "p_a",
        speakers: [speaker("p_b", 99_999)],
        pending: { id: "p_b", since: 99_999 },
        now: 100_000,
      }),
    );
    expect(r).toEqual({ id: "p_b", reason: "speaking", pending: null });
  });

  it("when the current stream vanishes and nobody else has one, nobody is featured", () => {
    const r = pickFeatured(input({ current: "p_a", hasStream: () => false }));
    expect(r).toEqual({ id: null, reason: "none", pending: null });
  });

  it("with nobody featured yet the first speaker is taken at once", () => {
    const r = pickFeatured(input({ speakers: [speaker("p_c", 99_990)], now: 100_000 }));
    expect(r.id).toBe("p_c");
  });

  it("two people talking at once never flap faster than every 1.5 s", () => {
    // Simulate a minute: A and B both speak the whole time, B started later.
    let current: string | null = "p_a";
    let currentSince = 0;
    let pending: FeatureInput["pending"] = null;
    const switches: number[] = [];
    for (let now = 1_000; now <= 60_000; now += 100) {
      const flip = now % 2_000 < 1_000;
      const speakers = [speaker("p_a", flip ? 900 : 700), speaker("p_b", flip ? 700 : 900)];
      const r = pickFeatured(input({ speakers, current, currentSince, pending, now }));
      pending = r.pending;
      if (r.id !== current) {
        switches.push(now);
        current = r.id;
        currentSince = now;
      }
    }
    for (let i = 1; i < switches.length; i++) expect(switches[i] - switches[i - 1]).toBeGreaterThanOrEqual(1_500);
  });
});

describe("purity", () => {
  it("does not mutate its input", () => {
    const i = input({
      speakers: [speaker("p_a", 99_000), speaker("p_b", 99_500)],
      captions: [caption("p_c", 99_000)],
      current: "p_c",
      currentSince: 99_000,
      pending: { id: "p_b", since: 99_500 },
    });
    const before = JSON.stringify({ ...i, hasStream: undefined });
    pickFeatured(i);
    expect(JSON.stringify({ ...i, hasStream: undefined })).toBe(before);
  });
});
