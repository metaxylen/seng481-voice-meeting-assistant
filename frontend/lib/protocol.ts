// WebSocket message types. Field names are the wire format (snake_case) and
// match docs/DESIGN.md section 6 exactly. Do not rename them here alone.

export type ParticipantInfo = {
  participant_id: string;
  name: string;
  language: string;
};

export type JoinedMessage = {
  type: "joined";
  participant_id: string;
  room_id: string;
  participants: ParticipantInfo[];
};

export type ParticipantsMessage = {
  type: "participants";
  participants: ParticipantInfo[];
};

export type TranscriptMessage = {
  type: "transcript";
  utterance_id: string;
  speaker_id: string;
  speaker_name: string;
  language: string;
  text: string;
  ts: number;
};

export type Timings = { stt: number; translate: number; total: number };

export type TranslationMessage = {
  type: "translation";
  utterance_id: string;
  speaker_id: string;
  speaker_name: string;
  source_language: string;
  target_language: string;
  source_text: string;
  text: string;
  translated: boolean;
  ts: number;
  timings_ms: Timings;
};

export type TtsAudioMessage = {
  type: "tts_audio";
  utterance_id: string;
  mime_type: string;
  audio_b64: string;
};

export type SummaryMessage = {
  type: "summary";
  language: string;
  text: string;
  action_items: string[];
  backend: "gemini" | "extractive";
};

export type MeetingEndedMessage = { type: "meeting_ended" };

export type ErrorMessage = {
  type: "error";
  code: string;
  message: string;
  utterance_id: string | null;
};

export type ServerMessage =
  | JoinedMessage
  | ParticipantsMessage
  | TranscriptMessage
  | TranslationMessage
  | TtsAudioMessage
  | SummaryMessage
  | MeetingEndedMessage
  | ErrorMessage;

const SERVER_TYPES: ReadonlySet<string> = new Set([
  "joined",
  "participants",
  "transcript",
  "translation",
  "tts_audio",
  "summary",
  "meeting_ended",
  "error",
]);

/** Returns null for invalid JSON, a non-object, or an unknown `type`. */
export function parseServerMessage(raw: string): ServerMessage | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== "object" || data === null) return null;
  const type = (data as { type?: unknown }).type;
  if (typeof type !== "string" || !SERVER_TYPES.has(type)) return null;
  return data as ServerMessage;
}

export function buildJoinMessage(
  roomId: string,
  name: string,
  language: string,
  tts: boolean,
): string {
  return JSON.stringify({
    type: "join",
    room_id: roomId,
    name,
    language,
    tts,
  });
}

export function buildUtteranceMessage(
  utteranceId: string,
  mimeType: string,
  audioB64: string,
  durationMs: number,
): string {
  return JSON.stringify({
    type: "utterance",
    utterance_id: utteranceId,
    mime_type: mimeType,
    audio_b64: audioB64,
    duration_ms: durationMs,
  });
}

export function buildEndMeetingMessage(): string {
  return JSON.stringify({ type: "end_meeting" });
}

export function buildLeaveMessage(): string {
  return JSON.stringify({ type: "leave" });
}
