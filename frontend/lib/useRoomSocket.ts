"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { BACKEND_WS_URL } from "@/lib/config";
import {
  buildEndMeetingMessage,
  buildJoinMessage,
  buildLeaveMessage,
  buildUtteranceMessage,
  parseServerMessage,
  type ErrorMessage,
  type ParticipantInfo,
  type SummaryMessage,
  type TtsAudioMessage,
} from "@/lib/protocol";
import {
  initialRoomState,
  roomReducer,
  type SocketStatus,
  type SubtitleLine,
} from "@/lib/roomState";
import type { JoinInfo } from "@/lib/session";

export type { SocketStatus, SubtitleLine };

export type RoomApi = {
  status: SocketStatus;
  participants: ParticipantInfo[];
  lines: SubtitleLine[];
  summary: SummaryMessage | null;
  ended: boolean;
  error: ErrorMessage | null;
  ttsQueue: TtsAudioMessage[];
  sendUtterance(audioB64: string, mimeType: string, durationMs: number): string;
  endMeeting(): void;
  leave(): void;
  reconnect(): void;
  clearError(): void;
};

export function useRoomSocket(info: JoinInfo | null): RoomApi {
  const [state, dispatch] = useReducer(roomReducer, initialRoomState);
  const [attempt, setAttempt] = useState(0);
  const wsRef = useRef<WebSocket | null>(null);

  // Primitive dependencies: a new `info` object with the same values must not reconnect.
  const roomId = info?.roomId;
  const name = info?.name;
  const language = info?.language;
  const tts = info?.tts ?? false;

  useEffect(() => {
    if (!roomId || !name || !language) return;
    let disposed = false;
    const ws = new WebSocket(BACKEND_WS_URL);
    wsRef.current = ws;

    // `join` is sent exactly once, and only after the socket is open.
    ws.onopen = () => {
      if (disposed) return;
      ws.send(buildJoinMessage(roomId, name, language, tts));
      dispatch({ type: "status", status: "open" });
    };
    ws.onmessage = (event) => {
      if (disposed) return;
      const msg = parseServerMessage(String(event.data));
      if (msg) dispatch({ type: "server", msg });
    };
    ws.onclose = () => {
      if (!disposed) dispatch({ type: "status", status: "closed" });
    };

    // Cleanup also runs between React StrictMode's double effect in development,
    // so only one live socket remains.
    return () => {
      disposed = true;
      if (wsRef.current === ws) wsRef.current = null;
      ws.close();
    };
  }, [roomId, name, language, tts, attempt]);

  const send = useCallback((payload: string): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(payload);
    return true;
  }, []);

  const sendUtterance = useCallback(
    (audioB64: string, mimeType: string, durationMs: number): string => {
      const id = crypto.randomUUID();
      send(buildUtteranceMessage(id, mimeType, audioB64, durationMs));
      return id;
    },
    [send],
  );

  const endMeeting = useCallback(() => {
    send(buildEndMeetingMessage());
  }, [send]);

  const leave = useCallback(() => {
    send(buildLeaveMessage());
    wsRef.current?.close();
  }, [send]);

  const reconnect = useCallback(() => {
    dispatch({ type: "status", status: "connecting" });
    setAttempt((n) => n + 1);
  }, []);

  const clearError = useCallback(() => dispatch({ type: "clearError" }), []);

  return {
    status: state.status,
    participants: state.participants,
    lines: state.lines,
    summary: state.summary,
    ended: state.ended,
    error: state.error,
    ttsQueue: state.ttsQueue,
    sendUtterance,
    endMeeting,
    leave,
    reconnect,
    clearError,
  };
}
