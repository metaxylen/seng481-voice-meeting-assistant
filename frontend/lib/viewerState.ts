// State of a viewer connection: the stage and the audience phones (T-39, T-40). One reducer for
// both, so they read the same messages the same way.
import type { ErrorMessage, ParticipantInfo, ServerMessage, SummaryMessage } from "@/lib/protocol";
import type { SpeakerActivity } from "@/lib/roomState";
import { addCaption, type StageCaption } from "@/lib/stage";

export type ViewerStatus = "connecting" | "open" | "reconnecting" | "closed";

export type ViewerState = {
  status: ViewerStatus;
  /** True once the server accepted the join (`joined` arrived). */
  joined: boolean;
  participants: ParticipantInfo[];
  audience: { total: number; byLanguage: Record<string, number> };
  captions: StageCaption[];
  /** Who is talking right now (the stage shows it; audience phones are not sent it). */
  speakers: SpeakerActivity[];
  summary: SummaryMessage | null;
  ended: boolean;
  error: ErrorMessage | null;
};

export type ViewerAction =
  | { type: "server"; msg: ServerMessage; at: number }
  | { type: "status"; status: ViewerStatus }
  | { type: "reset" };

export const initialViewerState: ViewerState = {
  status: "connecting",
  joined: false,
  participants: [],
  audience: { total: 0, byLanguage: {} },
  captions: [],
  speakers: [],
  summary: null,
  ended: false,
  error: null,
};

export function viewerReducer(state: ViewerState, action: ViewerAction): ViewerState {
  if (action.type === "status") return { ...state, status: action.status };
  if (action.type === "reset") return { ...initialViewerState, status: "connecting" };
  const msg = action.msg;
  switch (msg.type) {
    case "joined":
      return { ...state, joined: true, participants: msg.participants, error: null };
    case "participants":
      return {
        ...state,
        participants: msg.participants,
        speakers: state.speakers.filter((s) =>
          msg.participants.some((p) => p.participant_id === s.participantId),
        ),
      };
    case "speaking": {
      if (state.ended) return state;
      const rest = state.speakers.filter((s) => s.participantId !== msg.participant_id);
      if (!msg.active && rest.length === state.speakers.length) return state;
      const phase = msg.active ? "speaking" : "finishing";
      const entry: SpeakerActivity = {
        participantId: msg.participant_id,
        name: msg.name,
        phase,
        since: action.at,
      };
      return { ...state, speakers: [...rest, entry] };
    }
    case "translation":
      return {
        ...state,
        captions: addCaption(state.captions, msg, action.at, 200),
        // Their caption has landed: the "is speaking" line makes way for it.
        speakers: state.speakers.filter((s) => s.participantId !== msg.speaker_id),
      };
    case "audience":
      return { ...state, audience: { total: msg.total, byLanguage: msg.by_language } };
    case "summary":
      return { ...state, summary: msg };
    case "meeting_ended":
      return { ...state, ended: true, speakers: [] };
    case "error":
      return { ...state, error: msg };
    default:
      return state; // transcript, tts_audio, reaction: not for the state (reactions are events)
  }
}

/** Errors after which retrying the same join can never work. */
const FATAL = new Set([
  "meeting_ended",
  "invalid_room_id",
  "invalid_name",
  "unsupported_language",
  "name_taken",
  "room_full",
  "room_full_viewers",
]);

export function isFatalJoinError(code: string): boolean {
  return FATAL.has(code);
}

/** Wait before reconnect attempt number `attempt` (0-based): 1 s, 2 s, 4 s, then 5 s. */
export function reconnectDelayMs(attempt: number): number {
  return Math.min(5000, 1000 * 2 ** attempt);
}
