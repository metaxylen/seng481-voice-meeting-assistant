"use client";

import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import {
  CheckIcon,
  LeaveIcon,
  LinkIcon,
  SpeakerIcon,
  TextSizeIcon,
  TranscriptIcon,
} from "@/components/icons";
import { CAPTION_SIZES, type CaptionSize } from "@/lib/captionSize";

/** Closes a menu on Escape or a press outside it, and hands focus back to its button. */
function useDismiss(open: boolean, onClose: () => void) {
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    function onPointer(e: PointerEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) onClose();
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointer);
    };
  }, [open, onClose]);
  return boxRef;
}

const round =
  "relative flex size-12 shrink-0 items-center justify-center rounded-full text-soft transition-colors " +
  "hover:bg-white/10 hover:text-fg active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 sm:size-12";

/** A round icon button with a tooltip. The label is the accessible name. */
function BarButton({
  label,
  onClick,
  pressed,
  active = false,
  badge,
  children,
  buttonRef,
  expanded,
}: {
  label: string;
  onClick: () => void;
  pressed?: boolean;
  /** Lit in amber: a state worth seeing (drawer open, link copied). */
  active?: boolean;
  badge?: number;
  children: ReactNode;
  buttonRef?: Ref<HTMLButtonElement>;
  expanded?: boolean;
}) {
  return (
    <span className="group relative flex">
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-pressed={pressed}
        aria-expanded={expanded}
        onClick={onClick}
        className={round + (active ? " !bg-amber/15 !text-amber" : "")}
      >
        {children}
        {badge ? (
          <span
            aria-hidden="true"
            className="absolute right-0.5 top-0.5 flex min-w-[1.125rem] items-center justify-center rounded-full bg-amber px-1 text-xs font-bold leading-[1.125rem] text-page"
          >
            {badge}
          </span>
        ) : null}
      </button>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-full left-1/2 mb-3 -translate-x-1/2 whitespace-nowrap rounded-md bg-black px-2.5 py-1 text-sm font-bold text-fg opacity-0 shadow-lg transition-opacity max-sm:hidden group-hover:opacity-100 group-has-[:focus-visible]:opacity-100"
      >
        {label}
      </span>
    </span>
  );
}

export function ControlBar({
  mic,
  captionSize,
  onCaptionSize,
  showOriginal,
  onShowOriginal,
  drawerOpen,
  onToggleDrawer,
  drawerButtonRef,
  highlightCount,
  inviteCopied,
  onInvite,
  tts,
  readAloudMuted,
  onToggleReadAloud,
  canLeave,
  onLeave,
  onEnd,
}: {
  mic: ReactNode;
  captionSize: CaptionSize;
  onCaptionSize: (size: CaptionSize) => void;
  showOriginal: boolean;
  onShowOriginal: (on: boolean) => void;
  drawerOpen: boolean;
  onToggleDrawer: () => void;
  drawerButtonRef: Ref<HTMLButtonElement>;
  highlightCount: number;
  inviteCopied: boolean;
  onInvite: () => void;
  tts: boolean;
  readAloudMuted: boolean;
  onToggleReadAloud: () => void;
  /** False while the connection is down: ending a meeting needs the server. */
  canLeave: boolean;
  onLeave: () => void;
  onEnd: () => void;
}) {
  const [captionMenu, setCaptionMenu] = useState(false);
  const [leaveMenu, setLeaveMenu] = useState(false);
  const captionBox = useDismiss(captionMenu, () => setCaptionMenu(false));
  const leaveBox = useDismiss(leaveMenu, () => setLeaveMenu(false));

  return (
    <nav
      aria-label="Meeting controls"
      className="control-bar mx-auto flex w-fit max-w-full items-center gap-1 rounded-full p-2 sm:gap-2 sm:p-2.5"
    >
      {mic}
      <span aria-hidden="true" className="mx-1 h-8 w-px bg-white/10 sm:mx-2" />

      <div ref={captionBox} className="relative">
        <BarButton
          label="Caption settings"
          onClick={() => {
            setLeaveMenu(false);
            setCaptionMenu((o) => !o);
          }}
          expanded={captionMenu}
          active={captionMenu}
        >
          <TextSizeIcon />
        </BarButton>
        {captionMenu ? (
          <div
            role="group"
            aria-label="Caption settings"
            className="pop-in absolute bottom-full left-1/2 z-30 mb-4 flex w-64 -translate-x-1/2 flex-col gap-4 rounded-2xl border border-line bg-surface p-4 shadow-2xl"
          >
            <div className="flex flex-col gap-2">
              <p className="text-base font-bold text-fg">Caption size</p>
              <div role="group" aria-label="Caption size" className="flex rounded-full bg-page p-1">
                {CAPTION_SIZES.map((size) => {
                  const active = captionSize === size.id;
                  return (
                    <button
                      key={size.id}
                      type="button"
                      aria-pressed={active}
                      aria-label={size.name}
                      title={size.name}
                      onClick={() => onCaptionSize(size.id)}
                      className={
                        "min-h-11 flex-1 rounded-full text-base font-bold transition-colors " +
                        (active ? "bg-fg text-page" : "text-soft hover:text-fg")
                      }
                    >
                      {size.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-base font-bold text-fg">
              Show what was said
              <input
                type="checkbox"
                role="switch"
                checked={showOriginal}
                onChange={(e) => onShowOriginal(e.target.checked)}
                className="peer sr-only"
              />
              <span
                aria-hidden="true"
                className="relative h-7 w-12 shrink-0 rounded-full bg-raised ring-1 ring-inset ring-line transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-6 after:rounded-full after:bg-soft after:transition-transform peer-checked:bg-amber peer-checked:after:translate-x-5 peer-checked:after:bg-page peer-focus-visible:outline peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-2 peer-focus-visible:outline-amber"
              />
            </label>
          </div>
        ) : null}
      </div>

      <BarButton
        label={drawerOpen ? "Close transcript" : "Open transcript"}
        onClick={onToggleDrawer}
        pressed={drawerOpen}
        active={drawerOpen}
        badge={drawerOpen ? 0 : highlightCount}
        buttonRef={drawerButtonRef}
      >
        <TranscriptIcon />
      </BarButton>

      <BarButton
        label={inviteCopied ? "Invite link copied" : "Copy invite link"}
        onClick={onInvite}
        active={inviteCopied}
      >
        {inviteCopied ? <CheckIcon /> : <LinkIcon />}
      </BarButton>

      {tts ? (
        <BarButton
          label={readAloudMuted ? "Unmute read-aloud" : "Mute read-aloud"}
          onClick={onToggleReadAloud}
          pressed={readAloudMuted}
        >
          <SpeakerIcon muted={readAloudMuted} />
        </BarButton>
      ) : null}

      <span aria-hidden="true" className="mx-1 h-8 w-px bg-white/10 sm:mx-2" />

      <div ref={leaveBox} className="relative">
        <button
          type="button"
          aria-label="Leave or end the meeting"
          aria-expanded={leaveMenu}
          onClick={() => {
            setCaptionMenu(false);
            setLeaveMenu((o) => !o);
          }}
          className="flex h-12 w-14 items-center justify-center rounded-full bg-[var(--leave)] text-white transition-colors hover:bg-[var(--leave-hover)] active:scale-95 sm:w-[4.5rem]"
        >
          <LeaveIcon className="size-7" />
        </button>
        {leaveMenu ? (
          <div
            role="group"
            aria-label="Leave the meeting"
            className="pop-in absolute bottom-full right-0 z-30 mb-4 flex w-[min(19rem,calc(100vw-1.5rem))] flex-col gap-1.5 rounded-2xl border border-line bg-surface p-2 shadow-2xl"
          >
            <button
              type="button"
              onClick={onLeave}
              className="flex min-h-14 flex-col items-start justify-center rounded-xl px-4 py-2 text-left transition-colors hover:bg-raised"
            >
              <span className="text-base font-bold text-fg">Leave meeting</span>
              <span className="text-sm text-muted">The others carry on</span>
            </button>
            <button
              type="button"
              onClick={onEnd}
              disabled={!canLeave}
              className="flex min-h-14 flex-col items-start justify-center rounded-xl px-4 py-2 text-left transition-colors hover:bg-danger/10 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="text-base font-bold text-danger">End for everyone</span>
              <span className="text-sm text-muted">Closes the room and shows the recap</span>
            </button>
          </div>
        ) : null}
      </div>
    </nav>
  );
}
