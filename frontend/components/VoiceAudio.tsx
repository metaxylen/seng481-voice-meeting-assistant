"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { voiceVolume } from "@/lib/rtc/voice";

/**
 * Plays the other speakers' live voices through hidden <audio> elements, one per person. Browsers
 * may refuse sound before the first tap: then a small pill asks for one and every tap or key
 * press on the page retries. Captions and translation are not touched by any of this.
 */
export function VoiceAudio({
  streams,
  hear,
  ducked,
}: {
  streams: ReadonlyMap<string, MediaStream>;
  /** The header's "Hear voices" switch. */
  hear: boolean;
  /** A read-aloud clip is playing: the live voices step back. */
  ducked: boolean;
}) {
  const [blocked, setBlocked] = useState<ReadonlySet<string>>(new Set());
  const [retry, setRetry] = useState(0);
  const volume = voiceVolume(hear, ducked);

  const report = useCallback((id: string, isBlocked: boolean) => {
    setBlocked((current) => {
      if (current.has(id) === isBlocked) return current;
      const next = new Set(current);
      if (isBlocked) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  // The first gesture anywhere on the page unlocks audio for every voice.
  useEffect(() => {
    if (blocked.size === 0) return;
    const again = () => setRetry((n) => n + 1);
    window.addEventListener("pointerdown", again, { once: true });
    window.addEventListener("keydown", again, { once: true });
    return () => {
      window.removeEventListener("pointerdown", again);
      window.removeEventListener("keydown", again);
    };
  }, [blocked]);

  return (
    <>
      {[...streams].map(([id, stream]) => (
        <RemoteVoice key={id} id={id} stream={stream} volume={volume} retry={retry} report={report} />
      ))}
      {hear && blocked.size > 0 ? (
        <button
          type="button"
          onClick={() => setRetry((n) => n + 1)}
          className="glass fixed left-1/2 top-16 z-40 -translate-x-1/2 rounded-full px-4 py-2 text-sm font-bold text-amber shadow-lg sm:top-20"
        >
          Click to enable audio
        </button>
      ) : null}
    </>
  );
}

function RemoteVoice({
  id,
  stream,
  volume,
  retry,
  report,
}: {
  id: string;
  stream: MediaStream;
  volume: number;
  retry: number;
  report: (id: string, blocked: boolean) => void;
}) {
  const ref = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== stream) el.srcObject = stream;
    el.play().then(
      () => report(id, false),
      () => report(id, true),
    );
  }, [stream, retry, id, report]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.volume = volume;
    el.muted = volume === 0;
  }, [volume]);

  useEffect(() => () => report(id, false), [id, report]);

  return <audio ref={ref} autoPlay playsInline data-voice={id} className="hidden" />;
}
