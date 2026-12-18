"use client";

import { useEffect, type RefObject } from "react";

/**
 * Plays `stream` in the video element: sets `srcObject` once per stream object (never on every
 * render, which restarts playback and flickers) and clears it when the stream goes away.
 */
export function useAttachStream(ref: RefObject<HTMLVideoElement | null>, stream: MediaStream | null): void {
  useEffect(() => {
    const video = ref.current;
    if (!video || !stream) return;
    if (video.srcObject !== stream) video.srcObject = stream;
    // Autoplay can be refused (no user gesture yet); the video starts on the next play().
    video.play().catch(() => {});
    return () => {
      video.srcObject = null;
    };
  }, [ref, stream]);
}
