"use client";

import { useCallback, useSyncExternalStore } from "react";
import { CARD_MEDIA_QUERY, loadMinimised, saveMinimised } from "@/lib/assistant";

function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

let chosen: boolean | null = null;
const listeners = new Set<() => void>();
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Whether the reader collapsed the corner card to a pill (kept in this browser). */
export function useAssistantMinimised(): [boolean, (minimised: boolean) => void] {
  const minimised = useSyncExternalStore(
    subscribe,
    () => chosen ?? loadMinimised(browserStorage()),
    () => false,
  );
  const set = useCallback((next: boolean) => {
    chosen = next;
    saveMinimised(browserStorage(), next);
    listeners.forEach((l) => l());
  }, []);
  return [minimised, set];
}

function subscribeWidth(onChange: () => void): () => void {
  const mq = window.matchMedia(CARD_MEDIA_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/** True from 1024 px wide: the assistant is a corner card there, a drawer below. */
export function useCardLayout(): boolean {
  return useSyncExternalStore(
    subscribeWidth,
    () => window.matchMedia(CARD_MEDIA_QUERY).matches,
    () => false,
  );
}
