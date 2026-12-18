import { addAnswer, addQuestion, initialAssistantState, type AssistantState } from "@/lib/assistant";
import { appendChat } from "@/lib/chat";
import type {
  ChatServerMessage,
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

/** What someone has said so far in a sentence that is not finished (live partial caption). */
export type PartialCaption = {
  participantId: string;
  utteranceId: string;
  name: string;
  /** The spoken language: partials are never translated. */
  language: string;
  text: string;
  own: boolean;
  /** Milliseconds (Date.now) of the newest update; a partial nothing replaces is dropped later. */
  at: number;
};

/** A partial that no update or final replaced for this long is dropped (the speaker went quiet). */
export const PARTIAL_TTL_MS = 3000;
/** How many finished utterance ids are remembered, so a late partial cannot bring a line back. */
const DONE_IDS_KEPT = 40;

/** Drop partials older than the time to live; the same array when none is. */
export function expirePartials(partials: PartialCaption[], now: number): PartialCaption[] {
  const kept = partials.filter((p) => now - p.at < PARTIAL_TTL_MS);
  return kept.length === partials.length ? partials : kept;
}

export type SocketStatus = "connecting" | "open" | "closed";

/**
 * Someone else who is talking right now (T-42). `speaking`: their microphone hears them;
 * `finishing`: they stopped and their caption is on its way. Removed when the caption arrives.
 */
export type SpeakerActivity = {
  participantId: string;
  name: string;
  phase: "speaking" | "finishing";
  /** Milliseconds (Date.now) when this phase began; lets the UI drop stale entries. */
  since: number;
};

export type RoomState = {
  status: SocketStatus;
  selfId: string | null;
  participants: ParticipantInfo[];
  lines: SubtitleLine[];
  summary: SummaryMessage | null;
  ended: boolean;
  error: ErrorMessage | null;
  ttsQueue: TtsAudioMessage[];
  speakers: SpeakerActivity[];
  /** Live partial captions, at most one per speaker. */
  partials: PartialCaption[];
  /** Utterance ids whose final caption arrived (newest last). */
  doneIds: string[];
  /** The live AI assistant panel: notes, and your questions with their answers (T-41). */
  assistant: AssistantState;
  /** Unix seconds when the room was created (T-48); null until joined or from older backends. */
  startedAt: number | null;
  /** Participant ids whose camera is on (yourself included), oldest first (T-49). */
  cameras: string[];
  /** Who has their microphone on, as each person reported it; a missing id means unknown. */
  mics: Record<string, boolean>;
  /** Text chat (T-60), oldest first, each message already in your language. */
  chat: ChatServerMessage[];
  /** Counts the server's `chat_limit` refusals, so the chat panel can show its note each time. */
  chatLimited: number;
};

export type RoomAction =
  | { type: "server"; msg: ServerMessage }
  | { type: "status"; status: SocketStatus }
  | { type: "clearError" }
  | { type: "ask"; questionId: string; question: string }
  | { type: "expirePartials"; now: number }
  | { type: "localError"; code: string; message: string }
  /** Your own camera was announced (on) or stopped or refused (off): the server never echoes it. */
  | { type: "selfCamera"; on: boolean };

export const initialRoomState: RoomState = {
  status: "connecting",
  selfId: null,
  participants: [],
  lines: [],
  summary: null,
  ended: false,
  error: null,
  ttsQueue: [],
  speakers: [],
  partials: [],
  doneIds: [],
  assistant: initialAssistantState,
  startedAt: null,
  cameras: [],
  mics: {},
  chat: [],
  chatLimited: 0,
};

const keepPresent = (speakers: SpeakerActivity[], participants: ParticipantInfo[]) =>
  speakers.filter((s) => participants.some((p) => p.participant_id === s.participantId));

/** Add (once, at the end) or remove one id; the same array when nothing changes. */
export function setCamera(cameras: string[], participantId: string, on: boolean): string[] {
  const has = cameras.includes(participantId);
  if (on) return has ? cameras : [...cameras, participantId];
  return has ? cameras.filter((id) => id !== participantId) : cameras;
}

/** Keep only cameras of people still in the list (and your own id). */
export function keepPresentCameras(
  cameras: string[],
  participants: ParticipantInfo[],
  selfId: string | null,
): string[] {
  const kept = cameras.filter(
    (id) => id === selfId || participants.some((p) => p.participant_id === id),
  );
  return kept.length === cameras.length ? cameras : kept;
}

/** Keep only mic states of people still in the list. */
export function keepPresentMics(mics: Record<string, boolean>, participants: ParticipantInfo[]) {
  const ids = Object.keys(mics);
  const kept = ids.filter((id) => participants.some((p) => p.participant_id === id));
  return kept.length === ids.length ? mics : Object.fromEntries(kept.map((id) => [id, mics[id]]));
}

/** The final caption of an utterance arrived: its partial makes way, and a late one is ignored. */
function finishUtterance(state: RoomState, utteranceId: string): Pick<RoomState, "partials" | "doneIds"> {
  return {
    partials: state.partials.filter((p) => p.utteranceId !== utteranceId),
    doneIds: [...state.doneIds, utteranceId].slice(-DONE_IDS_KEPT),
  };
}

const without = (speakers: SpeakerActivity[], participantId: string) =>
  speakers.filter((s) => s.participantId !== participantId);

/** One place that turns server messages into UI state (live socket and demo mode). */
export function roomReducer(state: RoomState, action: RoomAction): RoomState {
  if (action.type === "status") {
    // A dropped connection hears nothing more, so nobody can still be shown as talking.
    const open = action.status === "open";
    return {
      ...state,
      status: action.status,
      speakers: open ? state.speakers : [],
      partials: open ? state.partials : [],
      cameras: open ? state.cameras : [],
      mics: open ? state.mics : {},
    };
  }
  if (action.type === "expirePartials") {
    const partials = expirePartials(state.partials, action.now);
    return partials === state.partials ? state : { ...state, partials };
  }
  if (action.type === "clearError") return { ...state, error: null };
  if (action.type === "selfCamera") {
    if (!state.selfId || (action.on && (state.ended || state.status !== "open"))) return state;
    const cameras = setCamera(state.cameras, state.selfId, action.on);
    return cameras === state.cameras ? state : { ...state, cameras };
  }
  if (action.type === "ask") {
    return { ...state, assistant: addQuestion(state.assistant, action.questionId, action.question) };
  }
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
        speakers: keepPresent(state.speakers, msg.participants),
        assistant: { ...state.assistant, available: msg.assistant ?? false },
        startedAt: typeof msg.started_at === "number" ? msg.started_at : null,
        error: null,
        // A new join: the server sends the cameras already on right after `participants`.
        cameras: [],
        mics: {},
        // The server sends the chat history right after joining; ids restart with a new room.
        chat: [],
      };
    case "participants":
      return {
        ...state,
        participants: msg.participants,
        speakers: keepPresent(state.speakers, msg.participants),
        cameras: keepPresentCameras(state.cameras, msg.participants, state.selfId),
        mics: keepPresentMics(state.mics, msg.participants),
      };
    case "mic":
      if (state.ended || state.mics[msg.participant_id] === msg.on) return state;
      return { ...state, mics: { ...state.mics, [msg.participant_id]: msg.on } };
    case "camera": {
      if (state.ended) return state;
      const cameras = setCamera(state.cameras, msg.participant_id, msg.on);
      return cameras === state.cameras ? state : { ...state, cameras };
    }
    case "rtc_offer":
    case "rtc_answer":
    case "rtc_ice":
    case "rtc_close":
      return state; // signaling is for the camera engine (lib/rtc/routing.ts), never for the UI state
    case "speaking": {
      if (state.ended) return state;
      const rest = without(state.speakers, msg.participant_id);
      const known = rest.length !== state.speakers.length;
      if (msg.active) {
        const entry: SpeakerActivity = {
          participantId: msg.participant_id,
          name: msg.name,
          phase: "speaking",
          since: Date.now(),
        };
        return { ...state, speakers: [...rest, entry] };
      }
      if (!known) return state;
      const entry: SpeakerActivity = {
        participantId: msg.participant_id,
        name: msg.name,
        phase: "finishing",
        since: Date.now(),
      };
      return { ...state, speakers: [...rest, entry] };
    }
    case "caption_partial": {
      if (state.ended || state.doneIds.includes(msg.utterance_id)) return state;
      const entry: PartialCaption = {
        participantId: msg.participant_id,
        utteranceId: msg.utterance_id,
        name: msg.name,
        language: msg.language,
        text: msg.text,
        own: msg.participant_id === state.selfId,
        at: Date.now(),
      };
      const rest = state.partials.filter((p) => p.participantId !== msg.participant_id);
      return { ...state, partials: [...rest, entry] };
    }
    case "transcript":
      return {
        ...state,
        ...finishUtterance(state, msg.utterance_id),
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
        // Their caption has landed: the "is speaking" line and the partial make way for it.
        speakers: without(state.speakers, msg.speaker_id),
        ...finishUtterance(state, msg.utterance_id),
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
    case "live_summary":
      return { ...state, assistant: { ...state.assistant, notes: msg } };
    case "answer":
      return { ...state, assistant: addAnswer(state.assistant, msg) };
    case "meeting_ended":
      return { ...state, ended: true, speakers: [], partials: [], cameras: [] };
    case "audience":
    case "reaction":
      return state; // audience counts and reactions are for the stage and phone pages (viewerState.ts)
    case "chat":
      if (state.ended) return state;
      return { ...state, chat: appendChat(state.chat, msg) };
    case "error":
      // Too many chat messages: a calm note in the chat panel, not the red banner (T-60).
      if (msg.code === "chat_limit") return { ...state, chatLimited: state.chatLimited + 1 };
      return { ...state, error: msg };
  }
}
