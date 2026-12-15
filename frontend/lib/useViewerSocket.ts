"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { BACKEND_WS_URL } from "@/lib/config";
import {
  buildJoinMessage,
  buildLeaveMessage,
  buildReactMessage,
  parseServerMessage,
} from "@/lib/protocol";
import {
  initialViewerState,
  isFatalJoinError,
  reconnectDelayMs,
  viewerReducer,
  type ViewerState,
} from "@/lib/viewerState";

export type ViewerApi = ViewerState & {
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

  return { ...state, sendReaction, reconnect, leave };
}
