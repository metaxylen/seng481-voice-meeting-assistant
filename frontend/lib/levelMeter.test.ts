import { describe, expect, it } from "vitest";
import { rms, smooth, toBars } from "@/lib/levelMeter";

describe("levelMeter", () => {
  it("rms_of_silence_is_zero", () => {
    expect(rms(new Float32Array(256))).toBe(0);
    expect(rms(new Float32Array(0))).toBe(0);
  });

  it("rms_of_full_scale_square_is_one", () => {
    const square = Float32Array.from({ length: 256 }, (_, i) => (i % 2 === 0 ? 1 : -1));
    expect(rms(square)).toBeCloseTo(1, 6);
    // Samples past full scale still read as at most 1.
    expect(rms(Float32Array.from([2, -2, 2, -2]))).toBe(1);
  });

  it("smooth_attacks_fast_and_releases_slow", () => {
    const up = smooth(0, 1, 0.6, 0.1);
    const down = smooth(1, 0, 0.6, 0.1);
    expect(up).toBeCloseTo(0.6, 6);
    expect(down).toBeCloseTo(0.9, 6);
    // Rising moves further in one step than falling does.
    expect(up - 0).toBeGreaterThan(1 - down);
    // A steady input stays where it is.
    expect(smooth(0.4, 0.4, 0.6, 0.1)).toBeCloseTo(0.4, 6);
  });

  it("toBars_clamps_and_counts", () => {
    expect(toBars(0, 5)).toBe(0);
    expect(toBars(1, 5)).toBe(5);
    expect(toBars(0.5, 4)).toBe(2);
    expect(toBars(-1, 5)).toBe(0);
    expect(toBars(3, 5)).toBe(5);
    expect(toBars(Number.NaN, 5)).toBe(0);
    // Room noise just above zero stays dark: the meter is flat in silence.
    expect(toBars(0.05, 5)).toBe(0);
  });
});
