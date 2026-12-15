"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * The page's own origin ("" while server rendering). Behind the T-33 tunnel this is the public
 * https address, so a QR code built from it opens on phones that are not on the laptop's network.
 */
export function useOrigin(): string {
  return useSyncExternalStore(
    subscribe,
    () => window.location.origin,
    () => "",
  );
}

const reducedQuery = "(prefers-reduced-motion: reduce)";

/** True when the person asked the system for less motion. */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const mq = window.matchMedia(reducedQuery);
      mq.addEventListener("change", notify);
      return () => mq.removeEventListener("change", notify);
    },
    () => window.matchMedia(reducedQuery).matches,
    () => false,
  );
}
