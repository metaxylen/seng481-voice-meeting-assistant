"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { addCounts, planFloaters, REACTIONS } from "@/lib/reactions";

export type ReactionLayerHandle = {
  /** Call with each `reaction` batch from the server. */
  push(counts: Record<string, number>): void;
};

type Floater = { id: number; emoji: string; x: number; size: number; dur: number; drift: number };
type Burst = { id: number; emoji: string; count: number };

const MAX_FLOATERS = 40;

/**
 * Overlay for the stage (T-44): every batch floats up from the bottom right, a big burst when
 * many people react at once. With reduced motion nothing moves: running counters instead.
 */
export const ReactionLayer = forwardRef<ReactionLayerHandle, { reducedMotion: boolean }>(
  function ReactionLayer({ reducedMotion }, ref) {
    const [floaters, setFloaters] = useState<Floater[]>([]);
    const [burst, setBurst] = useState<Burst | null>(null);
    const [totals, setTotals] = useState<Record<string, number>>({});
    const nextId = useRef(0);
    const timers = useRef(new Set<number>());

    useEffect(() => {
      const pending = timers.current;
      return () => {
        pending.forEach((t) => window.clearTimeout(t));
        pending.clear();
      };
    }, []);

    function later(fn: () => void, ms: number) {
      const t = window.setTimeout(() => {
        timers.current.delete(t);
        fn();
      }, ms);
      timers.current.add(t);
    }

    useImperativeHandle(ref, () => ({
      push(counts) {
        if (reducedMotion) {
          setTotals((t) => addCounts(t, counts));
          return;
        }
        const plan = planFloaters(counts);
        if (plan.floaters.length === 0) return;
        const made: Floater[] = plan.floaters.map((emoji) => ({
          id: nextId.current++,
          emoji,
          x: 4 + Math.random() * 40, // percent of the layer width; leaves room for a ~74 px emoji
          size: 44 + Math.random() * 30,
          dur: 3200 + Math.random() * 1800,
          drift: (Math.random() - 0.5) * 90,
        }));
        setFloaters((list) => [...list, ...made].slice(-MAX_FLOATERS));
        const ids = new Set(made.map((f) => f.id));
        later(() => setFloaters((list) => list.filter((f) => !ids.has(f.id))), 5200);
        if (plan.burst) {
          const id = nextId.current++;
          setBurst({ id, ...plan.burst });
          later(() => setBurst((b) => (b?.id === id ? null : b)), 1800);
        }
      },
    }));

    if (reducedMotion) {
      const shown = REACTIONS.filter((r) => (totals[r.emoji] ?? 0) > 0);
      if (shown.length === 0) return null;
      return (
        <div className="st-react-counters" role="status" aria-label="Audience reactions">
          {shown.map((r) => (
            <span key={r.emoji} className="st-react-counter">
              <span aria-hidden="true">{r.emoji}</span>
              <b>{totals[r.emoji]}</b>
            </span>
          ))}
        </div>
      );
    }

    return (
      <div className="st-react-layer" aria-hidden="true">
        {floaters.map((f) => (
          <span
            key={f.id}
            className="st-float"
            style={{
              left: `${f.x}%`,
              fontSize: `${f.size}px`,
              animationDuration: `${f.dur}ms`,
              ["--drift" as string]: `${f.drift}px`,
            }}
          >
            {f.emoji}
          </span>
        ))}
        {burst ? (
          <span key={burst.id} className="st-burst">
            <span className="st-burst-emoji">{burst.emoji}</span>
            <b>×{burst.count}</b>
          </span>
        ) : null}
      </div>
    );
  },
);
