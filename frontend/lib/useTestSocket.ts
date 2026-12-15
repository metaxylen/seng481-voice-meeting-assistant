"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BACKEND_WS_URL } from "@/lib/config";
import { parseServerMessage, type ServerMessage } from "@/lib/protocol";

export type TestSocketStatus = "connecting" | "open" | "closed";

/**
 * A WebSocket of its own for the ready screen's test sentences. It never sends `join`, so the
 * server keeps it out of every room: the answer comes back to this socket only.
 */
export function useTestSocket(onMessage: (msg: ServerMessage) => void): {
  status: TestSocketStatus;
  send(payload: string): boolean;
  reconnect(): void;
} {
  const [status, setStatus] = useState<TestSocketStatus>("connecting");
  const [attempt, setAttempt] = useState(0);
  const wsRef = useRef<WebSocket | null>(null);
  const onMessageRef = useRef(onMessage);
  useEffect(() => {
    onMessageRef.current = onMessage;
  });

  useEffect(() => {
    let disposed = false;
    const ws = new WebSocket(BACKEND_WS_URL);
    wsRef.current = ws;
    ws.onopen = () => {
      if (!disposed) setStatus("open");
    };
    ws.onmessage = (event) => {
      if (disposed) return;
      const msg = parseServerMessage(String(event.data));
      if (msg) onMessageRef.current(msg);
    };
    ws.onclose = () => {
      if (!disposed) setStatus("closed");
    };
    return () => {
      disposed = true;
      if (wsRef.current === ws) wsRef.current = null;
      ws.close();
    };
  }, [attempt]);

  const send = useCallback((payload: string): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(payload);
    return true;
  }, []);

  const reconnect = useCallback(() => {
    setStatus("connecting");
    setAttempt((n) => n + 1);
  }, []);

  return { status, send, reconnect };
}
