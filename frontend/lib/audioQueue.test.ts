import { describe, expect, it } from "vitest";
import { AudioQueue, pendingClips, toDataUrl } from "@/lib/audioQueue";

/** A fake `play` whose clips finish only when the test says so. */
function fakePlayer() {
  const calls: string[] = [];
  const finishers: Array<() => void> = [];
  const play = (src: string) =>
    new Promise<void>((resolve) => {
      calls.push(src);
      finishers.push(resolve);
    });
  const finish = async () => {
    finishers.shift()?.();
    // let the queue's promise callbacks run
    await new Promise((r) => setTimeout(r, 0));
  };
  return { play, calls, finish };
}

describe("AudioQueue", () => {
  it("plays clips in order, one at a time", async () => {
    const player = fakePlayer();
    const queue = new AudioQueue(player.play);
    queue.enqueue("a");
    queue.enqueue("b");
    queue.enqueue("c");
    expect(player.calls).toEqual(["a"]);
    await player.finish();
    expect(player.calls).toEqual(["a", "b"]);
    await player.finish();
    expect(player.calls).toEqual(["a", "b", "c"]);
  });

  it("length counts waiting and playing clips", async () => {
    const player = fakePlayer();
    const queue = new AudioQueue(player.play);
    expect(queue.length).toBe(0);
    queue.enqueue("a");
    queue.enqueue("b");
    expect(queue.length).toBe(2);
    await player.finish();
    expect(queue.length).toBe(1);
    await player.finish();
    expect(queue.length).toBe(0);
  });

  it("clear drops waiting clips", async () => {
    const player = fakePlayer();
    const queue = new AudioQueue(player.play);
    queue.enqueue("a");
    queue.enqueue("b");
    queue.enqueue("c");
    queue.clear();
    expect(queue.length).toBe(1); // "a" is still playing
    await player.finish();
    expect(player.calls).toEqual(["a"]);
    expect(queue.length).toBe(0);
  });
});

describe("toDataUrl", () => {
  it("toDataUrl builds a data url", () => {
    expect(
      toDataUrl({ type: "tts_audio", utterance_id: "u1", mime_type: "audio/mpeg", audio_b64: "QUJD" }),
    ).toBe("data:audio/mpeg;base64,QUJD");
  });
});

describe("AudioQueue now playing (T-45)", () => {
  it("reports the id of each clip as it starts and null when the queue is done", async () => {
    const player = fakePlayer();
    const seen: Array<string | null> = [];
    const queue = new AudioQueue(player.play, (id) => seen.push(id));
    queue.enqueue("a", "u1");
    queue.enqueue("b", "u2");
    expect(seen).toEqual(["u1"]);
    await player.finish();
    expect(seen).toEqual(["u1", "u2"]);
    await player.finish();
    expect(seen).toEqual(["u1", "u2", null]);
  });

  it("works without ids", async () => {
    const player = fakePlayer();
    const seen: Array<string | null> = [];
    const queue = new AudioQueue(player.play, (id) => seen.push(id));
    queue.enqueue("a");
    expect(seen).toEqual([null]);
    expect(player.calls).toEqual(["a"]);
  });
});

describe("pendingClips", () => {
  it("keeps only the newest clip when several piled up", () => {
    expect(pendingClips(["a", "b", "c"])).toEqual(["c"]);
    expect(pendingClips(["a"])).toEqual(["a"]);
    expect(pendingClips([])).toEqual([]);
  });
});
