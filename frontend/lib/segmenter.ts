/**
 * Cuts a stream of microphone levels into spoken segments. Pure: no audio, no timers, no DOM.
 * The caller feeds `push(level, nowMs)` about every 50 ms with an RMS level (0 to 1) and gets
 * back at most one event per call.
 *
 * Numbers (see docs/DESIGN.md section 8 for why):
 * - the first 300 ms measure the room noise; speech must rise above 2.5x that noise
 * - a segment ends after 800 ms below the threshold
 *   (500 ms cut 24 of 24 test sentences at a natural mid-sentence pause; 800 ms cuts 14 of 24;
 *   Whisper and Gemini are both much worse on half sentences)
 * - spoken audio shorter than 400 ms is dropped (a cough, a click)
 * - one segment never runs longer than 28 s, so with pre-roll it stays under the 30 s server limit
 */
export const CALIBRATION_MS = 300;
export const SILENCE_MS = 800;
export const MIN_SPEECH_MS = 400;
export const MAX_SEGMENT_MS = 28_000;
export const NOISE_FACTOR = 2.5;
/** A very quiet room must not make the threshold so low that breathing starts a segment. */
export const MIN_THRESHOLD = 0.015;
/** A loud room must not push the threshold above normal speech. */
export const MAX_THRESHOLD = 0.08;

export type SegmenterState = "calibrating" | "idle" | "speaking";

export type SegmenterEvent =
  | { type: "start"; atMs: number }
  /** Speech ended. `speechMs` runs from the start to the last loud sample. */
  | { type: "end"; atMs: number; speechMs: number; reason: "silence" | "max" }
  /** Speech ended but was too short to send. */
  | { type: "discard"; atMs: number; speechMs: number };

export type Segmenter = {
  push(level: number, nowMs: number): SegmenterEvent | null;
  /** Ends a segment in progress right now (the user tapped the mic off). */
  flush(nowMs: number): SegmenterEvent | null;
  state(): SegmenterState;
  /** The speech threshold, or null while the noise is still being measured. */
  threshold(): number | null;
};

export function thresholdFromNoise(noiseLevels: number[]): number {
  const mean = noiseLevels.length
    ? noiseLevels.reduce((sum, v) => sum + v, 0) / noiseLevels.length
    : 0;
  return Math.min(MAX_THRESHOLD, Math.max(MIN_THRESHOLD, mean * NOISE_FACTOR));
}

export function createSegmenter(): Segmenter {
  let state: SegmenterState = "calibrating";
  let calibrationStart: number | null = null;
  let noise: number[] = [];
  let threshold: number | null = null;
  let segmentStart = 0;
  let lastLoud = 0;

  function finish(atMs: number, reason: "silence" | "max"): SegmenterEvent {
    state = "idle";
    const speechMs = lastLoud - segmentStart;
    if (reason === "silence" && speechMs < MIN_SPEECH_MS) {
      return { type: "discard", atMs, speechMs };
    }
    return { type: "end", atMs, speechMs, reason };
  }

  return {
    push(level, nowMs) {
      if (state === "calibrating") {
        calibrationStart ??= nowMs;
        noise.push(level);
        if (nowMs - calibrationStart >= CALIBRATION_MS) {
          threshold = thresholdFromNoise(noise);
          noise = [];
          state = "idle";
        }
        return null;
      }
      const loud = level >= (threshold ?? MIN_THRESHOLD);
      if (state === "idle") {
        if (!loud) return null;
        state = "speaking";
        segmentStart = nowMs;
        lastLoud = nowMs;
        return { type: "start", atMs: nowMs };
      }
      if (loud) lastLoud = nowMs;
      if (nowMs - segmentStart >= MAX_SEGMENT_MS) return finish(nowMs, "max");
      if (nowMs - lastLoud >= SILENCE_MS) return finish(nowMs, "silence");
      return null;
    },
    flush(nowMs) {
      if (state !== "speaking") return null;
      lastLoud = Math.max(lastLoud, nowMs);
      return finish(nowMs, "silence");
    },
    state: () => state,
    threshold: () => threshold,
  };
}

/** Root-mean-square level (0 to 1) of one block of float samples from an AnalyserNode. */
export function rmsOf(samples: ArrayLike<number>): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / samples.length);
}
