"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { BACKEND_WS_URL } from "@/lib/config";
import type { AssistantState } from "@/lib/assistant";
import {
  buildAskMessage,
  buildCameraMessage,
  buildEndMeetingMessage,
  buildJoinMessage,
  buildPartialAudioMessage,
  buildLeaveMessage,
  buildRtcMessage,
  buildChatMessage,
  buildMicMessage,
  buildTtsMessage,
  buildSpeakingMessage,
  buildUtteranceMessage,
  parseServerMessage,
  type ChatServerMessage,
  type ErrorMessage,
  type ParticipantInfo,
  type SummaryMessage,
  type TtsAudioMessage,
} from "@/lib/protocol";
import {
  initialRoomState,
  roomReducer,
  type SocketStatus,
  type PartialCaption,
  type SpeakerActivity,
  type SubtitleLine,
} from "@/lib/roomState";
import type { CameraChannel, CameraClientMessage, RtcServerEvent } from "@/lib/rtc/contract";
import { routeServerMessage } from "@/lib/rtc/routing";
import {
  isFatalRoomError,
  isStaleNameError,
  reconnectDelayMs,
  shouldAutoReconnect,
} from "@/lib/roomReconnect";
import type { JoinInfo } from "@/lib/session";

export type { PartialCaption, SocketStatus, SpeakerActivity, SubtitleLine };

export type RoomApi = {
  status: SocketStatus;
  /** True while the socket dropped and the screen is rejoining by itself (status stays "connecting"). */
  reconnecting?: boolean;
  /** Our own participant id once the server confirmed the join. */
  selfId: string | null;
  participants: ParticipantInfo[];
  lines: SubtitleLine[];
  summary: SummaryMessage | null;
  ended: boolean;
  error: ErrorMessage | null;
  ttsQueue: TtsAudioMessage[];
  /** Other people who are talking right now, or whose caption is on its way (T-42). */
  speakers: SpeakerActivity[];
  /** What speakers have said so far in sentences still being spoken (live partial captions). */
  partials: PartialCaption[];
  /** Tell the room that your microphone hears speech (true) or stopped hearing it (false). */
  setSpeaking(active: boolean): void;
  /** Tell the room that your microphone is on or off, for the mic badge on your tile. */
  setMic(on: boolean): void;
  /** Switch read-aloud on or off for this participant. */
  setTts(on: boolean): void;
  /** Other people's mic state as they reported it; an id that is missing is unknown. */
  mics: Record<string, boolean>;
  /** The live AI assistant panel (T-41). */
  assistant: AssistantState;
  /** Unix seconds when the room was created, for the meeting clock (T-48); null if unknown. */
  startedAt: number | null;
  /** Ask the meeting; false when the socket is not open. The answer lands in `assistant`. */
  ask(question: string): boolean;
  /** Text chat (T-60): every message in your language, oldest first. */
  chat: ChatServerMessage[];
  /** Goes up each time the server refused a chat message for the rate limit. */
  chatLimited: number;
  /** Send a chat message in your language; false when the socket is not open. */
  sendChat(text: string): boolean;
  /**
   * Returns the utterance id, or null when the socket is not open (a local error is shown).
   * Pass the id the partials of this sentence used, so the final caption replaces them.
   */
  sendUtterance(
    audioB64: string,
    mimeType: string,
    durationMs: number,
    utteranceId?: string,
  ): string | null;
  /** Best effort: the audio so far of a sentence in progress; false when the socket is not open. */
  sendPartial(audioB64: string, mimeType: string, durationMs: number, utteranceId: string): boolean;
  endMeeting(): void;
  leave(): void;
  reconnect(): void;
  clearError(): void;
  /** The socket side of camera video (T-49): cameras on, signaling out, signaling in. */
  camera: CameraChannel;
};

export type CameraListener = (event: RtcServerEvent) => void;

/** Hand one event to every listener; one failing listener never breaks the socket handler. */
export function notifyListeners(listeners: Iterable<CameraListener>, event: RtcServerEvent): void {
  for (const listener of [...listeners]) {
    try {
      listener(event);
    } catch (err) {
      console.warn("[camera] listener failed", err);
    }
  }
}

export function useRoomSocket(info: JoinInfo | null): RoomApi {
  const [state, dispatch] = useReducer(roomReducer, initialRoomState);
  const [attempt, setAttempt] = useState(0);
  const wsRef = useRef<WebSocket | null>(null);
  const leavingRef = useRef(false);
  const retryRef = useRef(0);
  const [reconnecting, setReconnecting] = useState(false);
  const cameraListeners = useRef(new Set<CameraListener>());

  // Primitive dependencies: a new `info` object with the same values must not reconnect.
  const roomId = info?.roomId;
  const name = info?.name;
  const language = info?.language;
  const tts = info?.tts ?? false;
  // The latest read-aloud choice, so a reconnect joins with it and not with the first one.
  const ttsRef = useRef(tts);

  useEffect(() => {
    if (!roomId || !name || !language) return;
    let disposed = false;
    let fatal = false;
    let timer: number | undefined;
    leavingRef.current = false;
    const ws = new WebSocket(BACKEND_WS_URL);
    wsRef.current = ws;

    // `join` is sent exactly once, and only after the socket is open.
    ws.onopen = () => {
      if (disposed) return;
      ws.send(buildJoinMessage(roomId, name, language, ttsRef.current));
      dispatch({ type: "status", status: "open" });
    };
    ws.onmessage = (event) => {
      if (disposed) return;
      const msg = parseServerMessage(String(event.data));
      if (!msg) return;
      if (msg.type === "joined") {
        retryRef.current = 0;
        setReconnecting(false);
      }
      if (msg.type === "meeting_ended") fatal = true;
      if (msg.type === "error") {
        if (isStaleNameError(msg.code, retryRef.current > 0)) {
          ws.close(); // our old connection is still registered: wait and join again
          return;
        }
        if (isFatalRoomError(msg.code)) fatal = true;
      }
      const routed = routeServerMessage(msg);
      if (routed.state) dispatch({ type: "server", msg: routed.state });
      if (routed.event) {
        // The server refused our camera: it is not on in the room's view either.
        if (routed.event.type === "camera_limit") dispatch({ type: "selfCamera", on: false });
        notifyListeners(cameraListeners.current, routed.event);
      }
    };
    ws.onclose = () => {
      if (disposed || leavingRef.current) return;
      if (!shouldAutoReconnect({ disposed, leaving: leavingRef.current, fatal })) {
        setReconnecting(false);
        dispatch({ type: "status", status: "closed" });
        return;
      }
      // Dropped (backend restart, flaky Wi-Fi): rejoin with the same room, name and language.
      setReconnecting(true);
      dispatch({ type: "status", status: "connecting" });
      timer = window.setTimeout(() => setAttempt((n) => n + 1), reconnectDelayMs(retryRef.current++));
    };

    // Cleanup also runs between React StrictMode's double effect in development,
    // so only one live socket remains.
    return () => {
      disposed = true;
      window.clearTimeout(timer);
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
    (audioB64: string, mimeType: string, durationMs: number, utteranceId?: string): string | null => {
      const id = utteranceId ?? crypto.randomUUID();
      if (!send(buildUtteranceMessage(id, mimeType, audioB64, durationMs))) {
        dispatch({
          type: "localError",
          code: "not_sent",
          message: "Not sent: the connection is down. Reconnect and try again.",
        });
        return null;
      }
      return id;
    },
    [send],
  );

  const sendPartial = useCallback(
    (audioB64: string, mimeType: string, durationMs: number, utteranceId: string): boolean =>
      send(buildPartialAudioMessage(utteranceId, mimeType, audioB64, durationMs)),
    [send],
  );

  // A partial nothing replaced (the speaker went quiet, the final was lost) must not stay forever.
  const hasPartials = state.partials.length > 0;
  useEffect(() => {
    if (!hasPartials) return;
    const timer = setInterval(() => dispatch({ type: "expirePartials", now: Date.now() }), 1000);
    return () => clearInterval(timer);
  }, [hasPartials]);

  // Best effort: a lost "speaking" signal only means the indicator is skipped this once.
  const setSpeaking = useCallback(
    (active: boolean) => {
      send(buildSpeakingMessage(active));
    },
    [send],
  );

  const setMic = useCallback(
    (on: boolean) => {
      send(buildMicMessage(on));
    },
    [send],
  );

  const setTts = useCallback(
    (on: boolean) => {
      ttsRef.current = on;
      send(buildTtsMessage(on));
    },
    [send],
  );

  const ask = useCallback(
    (question: string): boolean => {
      const id = crypto.randomUUID();
      if (!send(buildAskMessage(id, question))) return false;
      dispatch({ type: "ask", questionId: id, question });
      return true;
    },
    [send],
  );

  const sendChat = useCallback((text: string): boolean => send(buildChatMessage(text)), [send]);

  const endMeeting = useCallback(() => {
    send(buildEndMeetingMessage());
  }, [send]);

  const leave = useCallback(() => {
    leavingRef.current = true;
    send(buildLeaveMessage());
    wsRef.current?.close();
  }, [send]);

  // The button after a refused join or a pause: one new socket now. The effect above also
  // retries by itself after a drop; either way it sends `join` again with the same room,
  // name and language once the socket is open.
  const reconnect = useCallback(() => {
    retryRef.current = 0;
    setReconnecting(false);
    dispatch({ type: "clearError" });
    dispatch({ type: "status", status: "connecting" });
    setAttempt((n) => n + 1);
  }, []);

  const clearError = useCallback(() => dispatch({ type: "clearError" }), []);

  const sendCamera = useCallback(
    (message: CameraClientMessage): boolean => {
      if (message.type === "camera") {
        if (!send(buildCameraMessage(message.on))) return false;
        // The server never echoes our own camera, so record it here (`cameras` includes us).
        dispatch({ type: "selfCamera", on: message.on });
        return true;
      }
      return send(buildRtcMessage(message));
    },
    [send],
  );

  const subscribeCamera = useCallback((listener: CameraListener) => {
    const listeners = cameraListeners.current;
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  const camera = useMemo<CameraChannel>(
    () => ({ cameras: state.cameras, send: sendCamera, subscribe: subscribeCamera }),
    [state.cameras, sendCamera, subscribeCamera],
  );

  return {
    status: state.status,
    reconnecting,
    selfId: state.selfId,
    participants: state.participants,
    lines: state.lines,
    summary: state.summary,
    ended: state.ended,
    error: state.error,
    ttsQueue: state.ttsQueue,
    speakers: state.speakers,
    partials: state.partials,
    startedAt: state.startedAt,
    setSpeaking,
    setMic,
    setTts,
    mics: state.mics,
    assistant: state.assistant,
    ask,
    chat: state.chat,
    chatLimited: state.chatLimited,
    sendChat,
    sendUtterance,
    sendPartial,
    endMeeting,
    leave,
    reconnect,
    clearError,
    camera,
  };
}
