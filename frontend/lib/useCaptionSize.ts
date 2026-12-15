"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  DEFAULT_CAPTION_SIZE,
  loadCaptionSize,
  saveCaptionSize,
  type CaptionSize,
} from "@/lib/captionSize";

function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

// The size chosen in this tab. It also covers browsers where storage is blocked,
// so a choice still applies for the visit even if it cannot be saved.
let chosen: CaptionSize | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): CaptionSize {
  return chosen ?? loadCaptionSize(browserStorage());
}

// The server has no saved size; the client switches to the saved one after hydration.
function getServerSnapshot(): CaptionSize {
  return DEFAULT_CAPTION_SIZE;
}

/** The reader's caption size and a setter that remembers it in this browser. */
export function useCaptionSize(): [CaptionSize, (size: CaptionSize) => void] {
  const size = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const setSize = useCallback((next: CaptionSize) => {
    chosen = next;
    saveCaptionSize(browserStorage(), next);
    listeners.forEach((listener) => listener());
  }, []);
  return [size, setSize];
}
