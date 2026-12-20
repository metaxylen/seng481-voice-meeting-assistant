"use client";
// Keeps the stage's featured person up to date (T-51). `pickFeatured` is pure; this hook owns the
// clock: it re-evaluates whenever the room changes, once a second, and every 250 ms while
// somebody is waiting to replace the person on screen (the 350 ms and 1.5 s timers).

import { useCallback, useEffect, useRef, useState } from "react";
import type { SpeakerActivity } from "@/lib/roomState";
import type { StageCaption } from "@/lib/stage";
import { visibleSpeakers } from "@/lib/speaking";
import { pickFeatured, type FeaturePending } from "@/lib/stageVideo";

export type FeaturedInput = {
  speakers: readonly SpeakerActivity[];
  captions: readonly StageCaption[];
  camerasOn: readonly string[];
  streams: ReadonlyMap<string, MediaStream>;
};

type Featured = { id: string | null; since: number; pending: FeaturePending | null };

const IDLE: Featured = { id: null, since: 0, pending: null };
const SLOW_TICK_MS = 1000;
const FAST_TICK_MS = 250;

/** The participant id to show above the captions, or null when nobody has a video. */
export function useFeaturedSpeaker(input: FeaturedInput): string | null {
  const [featured, setFeatured] = useState<Featured>(IDLE);
  const inputRef = useRef(input);
  useEffect(() => {
    inputRef.current = input;
  });

  const evaluate = useCallback(() => {
    const now = Date.now();
    setFeatured((prev) => {
      const { speakers, captions, camerasOn, streams } = inputRef.current;
      const next = pickFeatured({
        speakers: visibleSpeakers(speakers, null, now),
        captions,
        camerasOn,
        hasStream: (id) => streams.has(id),
        current: prev.id,
        currentSince: prev.since,
        pending: prev.pending,
        now,
      });
      const samePending =
        next.pending === prev.pending ||
        (next.pending !== null &&
          prev.pending !== null &&
          next.pending.id === prev.pending.id &&
          next.pending.since === prev.pending.since);
      if (next.id === prev.id && samePending) return prev;
      return { id: next.id, since: next.id === prev.id ? prev.since : now, pending: next.pending };
    });
  }, []);

  // Something in the room changed: look again right away (in a timeout, so React is not
  // asked to update during the effect itself).
  const { speakers, captions, camerasOn, streams } = input;
  useEffect(() => {
    const t = window.setTimeout(evaluate, 0);
    return () => window.clearTimeout(t);
  }, [speakers, captions, camerasOn, streams, evaluate]);

  const waiting = featured.pending !== null;
  useEffect(() => {
    const t = window.setInterval(evaluate, waiting ? FAST_TICK_MS : SLOW_TICK_MS);
    return () => window.clearInterval(t);
  }, [waiting, evaluate]);

  return featured.id;
}
