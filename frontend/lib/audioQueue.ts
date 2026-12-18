import type { TtsAudioMessage } from "@/lib/protocol";

export type PlayFn = (src: string) => Promise<void>;

/**
 * One <audio> element at a time. `play` resolves when the clip ends or is stopped and
 * rejects when the browser cannot play it (for example the mock backend's fake bytes).
 */
export function createAudioPlayer(): {
  play: PlayFn;
  stop: () => void;
  /** Volume 0..1 for the clip playing now and the ones after it (ducking, T-45). */
  duck: (level: number) => void;
} {
  let current: HTMLAudioElement | null = null;
  let volume = 1;

  function play(src: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const audio = new Audio(src);
      audio.volume = volume;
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

  function duck(level: number): void {
    volume = Math.min(1, Math.max(0, level));
    if (current) current.volume = volume;
  }

  return { play, stop, duck };
}

/** Only the newest clip of a batch is worth saying: older ones belong to captions already gone. */
export function pendingClips<T>(fresh: T[]): T[] {
  return fresh.length > 1 ? fresh.slice(-1) : fresh;
}

/** A silent 1-sample WAV. Playing it inside a click tells the browser sound is allowed here. */
const SILENT_WAV =
  "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAACJWAAACABAAZGF0YQAAAAA=";

/** Call from a click or tap handler: later clips (which arrive without a gesture) may then play. */
export function unlockAudio(): void {
  if (typeof Audio === "undefined") return;
  try {
    void new Audio(SILENT_WAV).play().catch(() => {});
  } catch {
    // No audio support: nothing to unlock.
  }
}

const defaultPlayer = typeof window === "undefined" ? null : createAudioPlayer();

function defaultPlay(src: string): Promise<void> {
  return defaultPlayer ? defaultPlayer.play(src) : Promise.resolve();
}

/** Plays clips in arrival order, one at a time, so two close sentences never overlap. */
export class AudioQueue {
  private waiting: Array<{ src: string; id: string | null }> = [];
  private playing = false;

  /**
   * `onNowPlaying` hears the id of the clip that starts (given to `enqueue`) and null when the
   * queue goes quiet; the room uses it to badge the caption being dubbed (T-45).
   */
  constructor(
    private readonly play: PlayFn = defaultPlay,
    private readonly onNowPlaying?: (id: string | null) => void,
  ) {}

  enqueue(src: string, id: string | null = null): void {
    this.waiting.push({ src, id });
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
    const clip = this.waiting.shift();
    if (clip === undefined) {
      this.onNowPlaying?.(null);
      return;
    }
    this.playing = true;
    this.onNowPlaying?.(clip.id);
    // A clip that fails to play must not block the ones after it.
    this.play(clip.src)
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
