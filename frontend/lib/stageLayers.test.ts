import { describe, expect, it } from "vitest";
import {
  initialLayers,
  layersReducer,
  layersShown,
  sameTarget,
  type LayersState,
  type LayerTarget,
} from "@/lib/stageLayers";

const target = (key: string): LayerTarget => ({
  key,
  stream: { id: `stream-${key}` } as unknown as MediaStream,
  name: key.toUpperCase(),
  language: "en",
});

const A = target("p_a");
const B = target("p_b");

const run = (...actions: Parameters<typeof layersReducer>[1][]): LayersState =>
  actions.reduce(layersReducer, initialLayers);

describe("stage video layers", () => {
  it("starts with nothing shown", () => {
    expect(layersShown(initialLayers)).toBe(false);
  });

  it("loads the first person on a hidden layer and shows it only after its first frame played", () => {
    const loading = run({ type: "target", target: A });
    expect(loading).toMatchObject({ a: A, front: null, leaving: null });
    expect(layersShown(loading)).toBe(false);
    const playing = layersReducer(loading, { type: "played", slot: "a" });
    expect(playing.front).toBe("a");
    expect(layersShown(playing)).toBe(true);
  });

  it("a new person loads on the other layer and the old one stays on screen until the frame played", () => {
    const state = run({ type: "target", target: A }, { type: "played", slot: "a" }, { type: "target", target: B });
    expect(state).toMatchObject({ a: A, b: B, front: "a", leaving: null });
    const switched = layersReducer(state, { type: "played", slot: "b" });
    expect(switched).toMatchObject({ front: "b", leaving: "a" });
    const settled = layersReducer(switched, { type: "settled" });
    expect(settled).toMatchObject({ a: null, b: B, front: "b", leaving: null });
  });

  it("switching back and forth keeps using both layers", () => {
    let s = run({ type: "target", target: A }, { type: "played", slot: "a" });
    s = [B, A, B].reduce((acc, t) => {
      const slot = acc.front === "a" ? "b" : "a";
      const loaded = layersReducer(acc, { type: "target", target: t });
      return layersReducer(layersReducer(loaded, { type: "played", slot }), { type: "settled" });
    }, s);
    expect(s.front).toBe("b");
    expect(s[s.front as "a" | "b"]?.key).toBe("p_b");
    expect(s.leaving).toBeNull();
  });

  it("a person who is replaced before their first frame never reaches the screen", () => {
    const c = target("p_c");
    const s = run(
      { type: "target", target: A },
      { type: "played", slot: "a" },
      { type: "target", target: B },
      { type: "target", target: c },
    );
    expect(s).toMatchObject({ a: A, b: c, front: "a" });
  });

  it("asking for the person on screen again changes nothing, and a new stream swaps in place", () => {
    const s = run({ type: "target", target: A }, { type: "played", slot: "a" });
    expect(layersReducer(s, { type: "target", target: A })).toEqual(s);
    const rebuilt = { ...A, stream: { id: "new" } as unknown as MediaStream };
    const swapped = layersReducer(s, { type: "target", target: rebuilt });
    expect(swapped).toMatchObject({ a: rebuilt, front: "a", leaving: null });
  });

  it("returning to the person still fading out drops the stale layer", () => {
    const s = run(
      { type: "target", target: A },
      { type: "played", slot: "a" },
      { type: "target", target: B },
      { type: "played", slot: "b" },
      { type: "target", target: A },
    );
    // A loads afresh (a new layer, a new first frame); B stays on screen until then.
    expect(s).toMatchObject({ front: "b", b: B, a: A, leaving: null });
    expect(s.a?.seq).toBeGreaterThan(s.b?.seq ?? 99);
  });

  it("no one to show fades the visible layer out, then clears everything", () => {
    const s = run({ type: "target", target: A }, { type: "played", slot: "a" }, { type: "target", target: null });
    expect(s).toMatchObject({ front: null, leaving: "a" });
    expect(layersShown(s)).toBe(true);
    expect(layersReducer(s, { type: "settled" })).toEqual(initialLayers);
  });

  it("no one to show while still loading clears at once", () => {
    expect(run({ type: "target", target: A }, { type: "target", target: null })).toEqual(initialLayers);
  });

  it("ignores a played event of an empty layer and a repeated one", () => {
    expect(layersReducer(initialLayers, { type: "played", slot: "b" })).toBe(initialLayers);
    const s = run({ type: "target", target: A }, { type: "played", slot: "a" });
    expect(layersReducer(s, { type: "played", slot: "a" })).toBe(s);
  });

  it("compares targets by person, stream and label", () => {
    expect(sameTarget(A, { ...A })).toBe(true);
    expect(sameTarget(A, B)).toBe(false);
    expect(sameTarget(A, null)).toBe(false);
    expect(sameTarget(null, null)).toBe(true);
  });
});
