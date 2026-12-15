import type {
  ErrorMessage,
  ParticipantInfo,
  ServerMessage,
  SummaryMessage,
  Timings,
  TtsAudioMessage,
} from "@/lib/protocol";

export type SubtitleLine = {
  id: string;
  speakerName: string;
  text: string;
  ts: number;
  own: boolean;
  /** Language code of `text`. */
  language?: string;
  /** What the speaker actually said, when `text` is a translation. */
  sourceText?: string;
  sourceLanguage?: string;
  /** Milliseconds the backend spent on this line (speech to text, translation, total). Only on lines heard from others. */
  timings?: Timings;
};

export type SocketStatus = "connecting" | "open" | "closed";

export type RoomState = {
  status: SocketStatus;
  selfId: string | null;
  participants: ParticipantInfo[];
  lines: SubtitleLine[];
  summary: SummaryMessage | null;
  ended: boolean;
  error: ErrorMessage | null;
  ttsQueue: TtsAudioMessage[];
};

export type RoomAction =
  | { type: "server"; msg: ServerMessage }
  | { type: "status"; status: SocketStatus }
  | { type: "clearError" }
  | { type: "localError"; code: string; message: string };

export const initialRoomState: RoomState = {
  status: "connecting",
  selfId: null,
  participants: [],
  lines: [],
  summary: null,
  ended: false,
  error: null,
  ttsQueue: [],
};

/** One place that turns server messages into UI state (live socket and demo mode). */
export function roomReducer(state: RoomState, action: RoomAction): RoomState {
  if (action.type === "status") return { ...state, status: action.status };
  if (action.type === "clearError") return { ...state, error: null };
  if (action.type === "localError") {
    return {
      ...state,
      error: {
        type: "error",
        code: action.code,
        message: action.message,
        utterance_id: null,
      },
    };
  }

  const msg = action.msg;
  switch (msg.type) {
    case "joined":
      return {
        ...state,
        selfId: msg.participant_id,
        participants: msg.participants,
        error: null,
      };
    case "participants":
      return { ...state, participants: msg.participants };
    case "transcript":
      return {
        ...state,
        lines: [
          ...state.lines,
          {
            id: `${msg.utterance_id}:own`,
            speakerName: msg.speaker_name,
            text: msg.text,
            ts: msg.ts,
            own: true,
            language: msg.language,
          },
        ],
      };
    case "translation":
      return {
        ...state,
        lines: [
          ...state.lines,
          {
            id: msg.utterance_id,
            speakerName: msg.speaker_name,
            text: msg.text,
            ts: msg.ts,
            own: false,
            language: msg.target_language,
            sourceText: msg.translated ? msg.source_text : undefined,
            sourceLanguage: msg.source_language,
            timings: msg.timings_ms,
          },
        ],
      };
    case "test_result": // only the ready screen reads it, on its own socket
      return state;
    case "tts_audio":
      return { ...state, ttsQueue: [...state.ttsQueue, msg] };
    case "summary":
      return { ...state, summary: msg };
    case "meeting_ended":
      return { ...state, ended: true };
    case "error":
      return { ...state, error: msg };
  }
}
