"use client";

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { initials, speakerTint } from "@/components/SpeakerChip";
import { CameraOnIcon } from "@/components/cinema/CameraIcons";
import { MicBadge } from "@/components/cinema/MicBadge";
import { CloseIcon } from "@/components/cinema/icons";
import { TINT_VAR } from "@/components/cinema/tint";
import { joinedText, type PeopleRow } from "@/lib/peoplePanel";

/** How often the "Joined 3 min ago" texts are refreshed while the panel is open. */
const CLOCK_MS = 30_000;

/** The attribute on the header button that opens the panel: a click on it is not an outside click. */
export const PEOPLE_OPENER = "data-people-opener";

/**
 * Everyone in the room (T-59), like the People panel of Meet or Teams. From 1024 px a non-modal
 * drawer on the right that ends above the assistant card; below that a modal bottom sheet. It
 * closes with Escape (handled by the room's layer order), the close button or a click outside;
 * focus moves in on open and back to where it was on close.
 */
export function PeoplePanel({ rows, wide, onClose }: { rows: PeopleRow[]; wide: boolean; onClose: () => void }) {
  const panel = useRef<HTMLElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    closeButton.current?.focus();
    function onPointer(e: PointerEvent) {
      const target = e.target as Element | null;
      if (!target || panel.current?.contains(target) || target.closest(`[${PEOPLE_OPENER}]`)) return;
      onClose();
    }
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      before?.focus?.();
    };
  }, [onClose]);

  // The phone sheet is modal: Tab and Shift+Tab stay inside it.
  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (wide || e.key !== "Tab" || !panel.current) return;
    const items = [...panel.current.querySelectorAll<HTMLElement>("button, [href], [tabindex]:not([tabindex='-1'])")];
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  const count = rows.length;
  return (
    <div className="people-layer" data-wide={wide}>
      {wide ? null : <div aria-hidden="true" className="people-backdrop backdrop-in" />}
      <aside
        ref={panel}
        role={wide ? "complementary" : "dialog"}
        aria-modal={wide ? undefined : true}
        aria-labelledby="people-panel-title"
        onKeyDown={onKeyDown}
        className="people-panel glass glass-solid"
      >
        {wide ? null : <span aria-hidden="true" className="people-handle" />}
        <header className="flex items-center gap-3 px-5 pb-2 pt-4">
          <h2 id="people-panel-title" className="text-xl font-bold tracking-tight text-fg">
            People
          </h2>
          <span className="rounded-full bg-white/8 px-2.5 py-0.5 text-sm font-bold tabular-nums text-soft">
            {count}
            <span className="sr-only"> {count === 1 ? "person" : "people"} in the room</span>
          </span>
          <button
            ref={closeButton}
            type="button"
            onClick={onClose}
            aria-label="Close people panel"
            className="ml-auto flex size-11 items-center justify-center rounded-full text-muted transition-colors hover:bg-white/10 hover:text-fg"
          >
            <CloseIcon />
          </button>
        </header>
        <ul aria-label="People in the room" className="people-list">
          {rows.map((row) => (
            <PersonRow key={row.id} row={row} now={now} />
          ))}
        </ul>
        {count <= 1 ? (
          <p className="px-5 pb-5 pt-1 text-base text-muted">Only you so far. Share the invite link to bring people in.</p>
        ) : null}
      </aside>
    </div>
  );
}

function PersonRow({ row, now }: { row: PeopleRow; now: number }) {
  const tint = speakerTint(row.name, row.you);
  const joined = joinedText(row.joinedAt, now);
  const states = [row.speaking ? "speaking" : null, row.camera ? "camera on" : null, row.mic === "off" ? "mic off" : null]
    .filter(Boolean)
    .join(", ");
  return (
    <li
      className="people-row"
      data-speaking={row.speaking}
      aria-label={`${row.you ? `You (${row.name})` : row.name}, ${row.language}${states ? `, ${states}` : ""}, ${joined}`}
      style={{ "--tint": TINT_VAR[tint] } as CSSProperties}
    >
      <span aria-hidden="true" className="people-avatar">
        {initials(row.name) || "?"}
      </span>
      <span aria-hidden="true" className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-base font-bold text-fg">{row.name}</span>
          {row.you ? <span className="people-you">You</span> : null}
        </span>
        <span className="flex items-center gap-2 text-sm text-muted">
          <span className="people-lang">{row.language}</span>
          <span className="truncate">{joined}</span>
        </span>
      </span>
      <span aria-hidden="true" className="flex shrink-0 items-center gap-2">
        {row.camera ? (
          <span className="people-cam" title="Camera on">
            <CameraOnIcon className="size-4" />
          </span>
        ) : null}
        {row.mic ? <MicBadge state={row.mic} compact /> : null}
      </span>
    </li>
  );
}
