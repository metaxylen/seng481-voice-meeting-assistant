"use client";

import { useEffect } from "react";
import { CloseIcon } from "@/components/cinema/icons";

const SHORTCUTS = [
  { key: "Space", label: "Tap to start or stop the mic" },
  { key: "T", label: "Toggle transcript drawer" },
  { key: "A", label: "Toggle AI assistant panel" },
  { key: "O", label: "Show or hide original words" },
  { key: "V", label: "Turn the camera on or off" },
  { key: "P", label: "Show the people in the room" },
  { key: "C", label: "Open the chat" },
  { key: "Z", label: "Toggle Zen focus mode" },
  { key: "?", label: "Open keyboard shortcuts" },
  { key: "Esc", label: "Close open panels & dialogs" },
] as const;

export function ShortcutsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="glass w-full max-w-sm rounded-3xl border border-white/10 p-5 shadow-[0_24px_80px_rgb(0_0_0/0.6)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold text-fg">Keyboard shortcuts</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts"
            className="flex size-9 items-center justify-center rounded-full text-muted transition-colors hover:bg-white/10 hover:text-fg"
          >
            <CloseIcon />
          </button>
        </div>
        <ul className="space-y-2.5">
          {SHORTCUTS.map((item) => (
            <li key={item.key} className="flex items-center justify-between gap-3 text-sm">
              <span className="text-soft">{item.label}</span>
              <kbd className="rounded-lg border border-white/15 bg-white/5 px-2 py-0.5 font-mono text-xs font-semibold text-fg">
                {item.key}
              </kbd>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
