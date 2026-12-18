"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { BACKEND_WS_URL } from "@/lib/config";
import {
  buildJoinMessage,
  buildLeaveMessage,
  buildReactMessage,
  buildRtcMessage,
  parseServerMessage,
} from "@/lib/protocol";
import type { CameraChannel, CameraClientMessage, RtcServerEvent } from "@/lib/rtc/contract";
import { routeServerMessage } from "@/lib/rtc/routing";
import {
  initialViewerState,
  isFatalJoinError,
  reconnectDelayMs,
  viewerReducer,
  type ViewerState,
} from "@/lib/viewerState";

export type ViewerApi = ViewerState & {
  /**
   * Camera video (T-49). The stage receives it; for an audience phone it is inert (`send`
   * returns false, `subscribe` does nothing): the phone never takes part in camera video.
   */
  camera: CameraChannel;
  /** True when the reaction was handed to an open socket. */
  sendReaction(emoji: string): boolean;
  /** Reconnect now (after a fatal close the button on the screen uses this). */
  reconnect(): void;
  leave(): void;
};

type Options = {
  roomId: string;
  name: string;
  language: string;
  role: "viewer" | "stage";
  /** False keeps the socket closed (the phone page before a language is picked). */
  enabled?: boolean;
  /** Called for each reaction batch the server sends (stage only). */
  onReaction?: (counts: Record<string, number>) => void;
};

type Listener = (event: RtcServerEvent) => void;
const NO_CAMERAS: readonly string[] = [];
const noUnsubscribe = () => {};

/** An audience phone's camera channel: it cannot send and hears nothing. */
export const INERT_CAMERA_CHANNEL: CameraChannel = {
  cameras: NO_CAMERAS,
  send: () => false,
  subscribe: () => noUnsubscribe,
};

/**
 * Send from a viewer connection. Only the stage may send, and only signaling (`rtc_*`): a
 * `camera` message from the stage, or anything from an audience phone, never reaches the socket.
 */
export function viewerCameraSend(
  role: "viewer" | "stage",
  message: CameraClientMessage,
  sendRaw: (payload: string) => boolean,
): boolean {
  if (role === "viewer" || message.type === "camera") return false;
  return sendRaw(buildRtcMessage(message));
}

/**
 * One viewer connection for the stage and the audience phones. Unlike the room screen it
 * reconnects by itself (phones lose signal and wake from sleep in a lecture hall), and it
 * never sends a microphone message.
 */
export function useViewerSocket({
  roomId,
  name,
  language,
  role,
  enabled = true,
  onReaction,
}: Options): ViewerApi {
  const [state, dispatch] = useReducer(viewerReducer, initialViewerState);
  const [attempt, setAttempt] = useState(0);
  const wsRef = useRef<WebSocket | null>(null);
  const leavingRef = useRef(false);
  const retryRef = useRef(0);
  const cameraListeners = useRef(new Set<Listener>());
  const reactionRef = useRef(onReaction);
  useEffect(() => {
    reactionRef.current = onReaction;
  }, [onReaction]);

  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    let fatal = false;
    let timer: number | undefined;
    leavingRef.current = false;
    const ws = new WebSocket(BACKEND_WS_URL);
    wsRef.current = ws;

    ws.onopen = () => {
      if (disposed) return;
      ws.send(buildJoinMessage(roomId, name, language, false, role));
      dispatch({ type: "status", status: "open" });
    };
    ws.onmessage = (event) => {
      if (disposed) return;
      const msg = parseServerMessage(String(event.data));
      if (!msg) return;
      if (msg.type === "reaction") {
        reactionRef.current?.(msg.counts);
        return;
      }
      const routed = routeServerMessage(msg);
      if (routed.event) {
        // Only the stage is ever sent signaling; a phone has no listener.
        for (const listener of [...cameraListeners.current]) {
          try {
            listener(routed.event);
          } catch (err) {
            console.warn("[camera] listener failed", err);
          }
        }
        return;
      }
      if (msg.type === "joined") retryRef.current = 0;
      if (msg.type === "meeting_ended") fatal = true;
      if (msg.type === "error" && isFatalJoinError(msg.code)) fatal = true;
      dispatch({ type: "server", msg, at: Date.now() });
      // The server keeps a refused socket open: close it so the page shows the problem
      // (and the Try again button) instead of waiting for captions that will never come.
      if (fatal && msg.type === "error") ws.close();
    };
    ws.onclose = () => {
      if (disposed || leavingRef.current) return;
      if (fatal) {
        dispatch({ type: "status", status: "closed" });
        return;
      }
      dispatch({ type: "status", status: "reconnecting" });
      timer = window.setTimeout(
        () => setAttempt((n) => n + 1),
        reconnectDelayMs(retryRef.current++),
      );
    };

    return () => {
      disposed = true;
      window.clearTimeout(timer);
      if (wsRef.current === ws) wsRef.current = null;
      ws.close();
    };
  }, [roomId, name, language, role, enabled, attempt]);

  const sendReaction = useCallback((emoji: string): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(buildReactMessage(emoji));
    return true;
  }, []);

  const reconnect = useCallback(() => {
    retryRef.current = 0;
    dispatch({ type: "reset" });
    setAttempt((n) => n + 1);
  }, []);

  const leave = useCallback(() => {
    leavingRef.current = true;
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(buildLeaveMessage());
    ws?.close();
  }, []);

  const sendRaw = useCallback((payload: string): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(payload);
    return true;
  }, []);

  const subscribe = useCallback((listener: Listener) => {
    const listeners = cameraListeners.current;
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  const sendCamera = useCallback(
    (message: CameraClientMessage) => viewerCameraSend(role, message, sendRaw),
    [role, sendRaw],
  );

  const camera = useMemo<CameraChannel>(
    () =>
      role === "viewer"
        ? INERT_CAMERA_CHANNEL
        : { cameras: state.cameras, send: sendCamera, subscribe },
    [role, state.cameras, sendCamera, subscribe],
  );

  return { ...state, camera, sendReaction, reconnect, leave };
}
