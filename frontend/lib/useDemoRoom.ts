"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import type { CameraChannel } from "@/lib/rtc/contract";
import { DEMO_SCRIPT, DEMO_SELF_ID, DEMO_SUMMARY } from "@/lib/demo";
import { parseServerMessage, type ServerMessage } from "@/lib/protocol";
import { initialRoomState, roomReducer } from "@/lib/roomState";
import type { RoomApi } from "@/lib/useRoomSocket";

// The scripted demo has no backend and no other people: camera video is inert.
const DEMO_CAMERA: CameraChannel = {
  cameras: [],
  send: () => false,
  subscribe: () => () => {},
};

/**
 * Same shape as useRoomSocket, but fed by a script instead of a WebSocket.
 * Messages are serialised and parsed again, so they take the same path as live ones.
 */
export function useDemoRoom(): RoomApi {
  const [state, dispatch] = useReducer(roomReducer, {
    ...initialRoomState,
    status: "open" as const,
  });
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const feed = useCallback((msg: ServerMessage) => {
    const parsed = parseServerMessage(JSON.stringify(msg));
    if (parsed) dispatch({ type: "server", msg: parsed });
  }, []);

  useEffect(() => {
    const pending = DEMO_SCRIPT.map((step) =>
      setTimeout(() => feed(step.build(Date.now() / 1000)), step.at),
    );
    timers.current = pending;
    return () => pending.forEach(clearTimeout);
  }, [feed]);

  const sendUtterance = useCallback(
    (_audioB64?: string, _mimeType?: string, _durationMs?: number, utteranceId?: string): string => {
      const id = utteranceId ?? crypto.randomUUID();
      // Like the backend in mock mode: what you said comes back as your own line.
      timers.current.push(
        setTimeout(
          () =>
            feed({
              type: "transcript",
              utterance_id: id,
              speaker_id: DEMO_SELF_ID,
              speaker_name: "Doruk",
              language: "en",
              text: "[demo] mock transcript of your recording",
              ts: Date.now() / 1000,
            }),
          500,
        ),
      );
      return id;
    },
    [feed],
  );

  const endMeeting = useCallback(() => {
    feed({ type: "meeting_ended" });
    feed(DEMO_SUMMARY);
  }, [feed]);

  const noop = useCallback(() => {}, []);

  // Text chat (T-60) without a backend: your message comes back as your own, untranslated.
  const chatCount = useRef(0);
  const sendChat = useCallback(
    (text: string): boolean => {
      const original = text.trim();
      if (!original) return false;
      chatCount.current += 1;
      feed({
        type: "chat",
        id: `demo_chat_${chatCount.current}`,
        participant_id: DEMO_SELF_ID,
        name: "Doruk",
        source_language: "en",
        original,
        text: original,
        target_language: "en",
        translated: false,
        ts: Date.now() / 1000,
      });
      return true;
    },
    [feed],
  );

  return {
    status: state.status,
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
    setSpeaking: noop,
    setMic: noop,
    setTts: noop,
    mics: state.mics,
    // The scripted demo has no backend: `joined` without `assistant` shows the "needs a key" note.
    assistant: state.assistant,
    ask: useCallback(() => false, []),
    chat: state.chat,
    chatLimited: state.chatLimited,
    sendChat,
    sendUtterance,
    sendPartial: useCallback(() => false, []),
    endMeeting,
    leave: noop,
    reconnect: noop,
    clearError: useCallback(() => dispatch({ type: "clearError" }), []),
    camera: DEMO_CAMERA,
  };
}
