import type { TtsAudioMessage } from "@/lib/protocol";

export type PlayFn = (src: string) => Promise<void>;

/**
 * One <audio> element at a time. `play` resolves when the clip ends or is stopped and
 * rejects when the browser cannot play it (for example the mock backend's fake bytes).
 */
export function createAudioPlayer(): { play: PlayFn; stop: () => void } {
  let current: HTMLAudioElement | null = null;

  function play(src: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const audio = new Audio(src);
      current = audio;
      const finish = (failed: boolean) => {
        if (current === audio) current = null;
        if (failed) reject(new Error("audio playback failed"));
        else resolve();
      };
      audio.addEventListener("ended", () => finish(false), { once: true });
      audio.addEventListener("pause", () => finish(false), { once: true });
      audio.addEventListener("error", () => finish(true), { once: true });
      audio.play().catch(() => finish(true));
    });
  }

  function stop(): void {
    current?.pause();
  }

  return { play, stop };
}

const defaultPlayer = typeof window === "undefined" ? null : createAudioPlayer();

function defaultPlay(src: string): Promise<void> {
  return defaultPlayer ? defaultPlayer.play(src) : Promise.resolve();
}

/** Plays clips in arrival order, one at a time, so two close sentences never overlap. */
export class AudioQueue {
  private waiting: string[] = [];
  private playing = false;

  constructor(private readonly play: PlayFn = defaultPlay) {}

  enqueue(src: string): void {
    this.waiting.push(src);
    this.next();
  }

  /** Clips waiting plus the one playing. */
  get length(): number {
    return this.waiting.length + (this.playing ? 1 : 0);
  }

  /** Drops the waiting clips; the one playing (if any) is stopped by the player, not here. */
  clear(): void {
    this.waiting = [];
  }

  private next(): void {
    if (this.playing) return;
    const src = this.waiting.shift();
    if (src === undefined) return;
    this.playing = true;
    // A clip that fails to play must not block the ones after it.
    this.play(src)
      .catch(() => undefined)
      .finally(() => {
        this.playing = false;
        this.next();
      });
  }
}

/** The `src` for an <audio> element: the clip is inline, no extra request. */
export function toDataUrl(msg: TtsAudioMessage): string {
  return `data:${msg.mime_type};base64,${msg.audio_b64}`;
}
