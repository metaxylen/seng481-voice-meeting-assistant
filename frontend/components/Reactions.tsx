"use client";

import { useRef, useState } from "react";
import { allowTap, REACTIONS } from "@/lib/reactions";

type Pop = { id: number; emoji: string; dx: number };

/** The phone's row of reaction buttons (T-44). Taps are limited like the server does, quietly. */
export function Reactions({
  onReact,
  disabled = false,
}: {
  /** Returns true when the reaction was sent. */
  onReact: (emoji: string) => boolean;
  disabled?: boolean;
}) {
  const taps = useRef<number[]>([]);
  const nextId = useRef(0);
  const [pops, setPops] = useState<Pop[]>([]);

  function tap(emoji: string, nowMs: number) {
    const result = allowTap(taps.current, nowMs);
    taps.current = result.taps;
    if (!result.ok || !onReact(emoji)) return;
    navigator.vibrate?.(8);
    const id = nextId.current++;
    // Tiny local float so the tap feels answered even when the stage is far away.
    setPops((list) => [...list.slice(-8), { id, emoji, dx: (id % 5) * 14 - 28 }]);
    window.setTimeout(() => setPops((list) => list.filter((p) => p.id !== id)), 900);
  }

  return (
    <div className="ls-reactions" role="group" aria-label="Send a reaction to the big screen">
      <div className="ls-pops" aria-hidden="true">
        {pops.map((p) => (
          <span key={p.id} className="ls-pop" style={{ ["--dx" as string]: `${p.dx}px` }}>
            {p.emoji}
          </span>
        ))}
      </div>
      {REACTIONS.map((r) => (
        <button
          key={r.emoji}
          type="button"
          className="ls-react"
          disabled={disabled}
          aria-label={r.label}
          onClick={(e) => tap(r.emoji, e.timeStamp)}
        >
          <span aria-hidden="true">{r.emoji}</span>
        </button>
      ))}
    </div>
  );
}
