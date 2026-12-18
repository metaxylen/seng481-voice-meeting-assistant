"use client";

import { useCallback, useSyncExternalStore } from "react";
import { CARD_MEDIA_QUERY, CARD_ROOM_QUERY, loadMinimisedChoice, saveMinimised } from "@/lib/assistant";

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
  const mq = window.matchMedia(CARD_ROOM_QUERY);
  mq.addEventListener("change", listener);
  return () => {
    listeners.delete(listener);
    mq.removeEventListener("change", listener);
  };
}

/**
 * Whether the corner card is a pill: the reader's own choice (kept in this browser), or, when they
 * never chose, a pill on screens too narrow to show the card beside the captions and dock.
 */
export function useAssistantMinimised(): [boolean, (minimised: boolean) => void] {
  const minimised = useSyncExternalStore(
    subscribe,
    () => chosen ?? loadMinimisedChoice(browserStorage()) ?? !window.matchMedia(CARD_ROOM_QUERY).matches,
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
