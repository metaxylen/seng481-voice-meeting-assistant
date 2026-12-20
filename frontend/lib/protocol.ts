// WebSocket message types. Field names are the wire format (snake_case) and
// match docs/DESIGN.md section 6 exactly. Do not rename them here alone.
import type { CameraClientMessage } from "@/lib/rtc/contract";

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
  /** The live AI assistant runs in this room (T-41). Missing from older backends. */
  assistant?: boolean;
  /** Unix seconds when the room was created; the meeting clock counts from it (T-48). */
  started_at?: number;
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

/** A speaker's words so far, in their own language; the final caption replaces it. */
export type CaptionPartialMessage = {
  type: "caption_partial";
  participant_id: string;
  name: string;
  language: string;
  utterance_id: string;
  text: string;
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
  /** Dubbing (T-45): whose words these are, and which dubbing voice reads them. */
  speaker_id?: string | null;
  voice?: number | null;
};

export type SummaryMessage = {
  type: "summary";
  language: string;
  text: string;
  action_items: string[];
  backend: "gemini" | "extractive";
  /** Why the summary is extractive; missing from older backends. */
  fallback_reason?: "ai_off" | "ai_failed" | null;
};

/** Answer to `test_utterance` (the ready screen): only the sender gets it, no room sees it. */
export type TestResultMessage = {
  type: "test_result";
  utterance_id: string;
  language: string;
  text: string;
  translations: Record<string, string>;
  timings_ms: Timings;
};

/** Someone else's microphone heard speech start or stop (T-42). Never about yourself. */
export type SpeakingMessage = {
  type: "speaking";
  participant_id: string;
  name: string;
  active: boolean;
};

export type ActionItem = { owner: string | null; task: string; due: string | null };

/** The live assistant's notes so far, in your language (T-41). */
export type LiveSummaryMessage = {
  type: "live_summary";
  language: string;
  text: string;
  decisions: string[];
  action_items: ActionItem[];
  ts: number;
};

/** The answer to your own `ask` (T-41). */
export type AnswerMessage = {
  type: "answer";
  question_id: string;
  language: string;
  text: string;
};

export type MeetingEndedMessage = { type: "meeting_ended" };

/** Viewers in the room, in total and per language code. Sent when viewers come and go. */
export type AudienceMessage = {
  type: "audience";
  total: number;
  by_language: Record<string, number>;
};

/** A batch of audience reactions (every 250 ms), for the stage: how many of each emoji. */
export type ReactionMessage = {
  type: "reaction";
  counts: Record<string, number>;
};

/** Someone's camera went on or off (T-49). Never about yourself; never sent to audience phones. */
export type CameraMessage = {
  type: "camera";
  participant_id: string;
  on: boolean;
};

/** Someone's microphone went on or off. Never about yourself; never sent to audience phones. */
export type MicStatusMessage = {
  type: "mic";
  participant_id: string;
  on: boolean;
};

/**
 * One chat message for you (T-60): `text` is in your language (`target_language`); `original` is
 * what the sender typed. `translated: false` means `text` is the original (same language, or the
 * translation failed).
 */
export type ChatServerMessage = {
  type: "chat";
  id: string;
  participant_id: string;
  name: string;
  source_language: string;
  original: string;
  text: string;
  target_language: string;
  translated: boolean;
  ts: number;
};

/** WebRTC signaling relayed from one participant (`from`) to you only (T-49). */
/** `channel: "voice"` marks the live-voice connection between speakers; missing means camera video. */
export type RtcOfferMessage = { type: "rtc_offer"; from: string; sdp: string; channel?: "voice" };
export type RtcAnswerMessage = { type: "rtc_answer"; from: string; sdp: string; channel?: "voice" };
export type RtcIceMessage = { type: "rtc_ice"; from: string; candidate: RTCIceCandidateInit; channel?: "voice" };

/** A speaker or the stage left: close the video connection with this id (T-49). */
export type RtcCloseMessage = { type: "rtc_close"; participant_id: string };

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
  | CaptionPartialMessage
  | TestResultMessage
  | TtsAudioMessage
  | SummaryMessage
  | SpeakingMessage
  | LiveSummaryMessage
  | AnswerMessage
  | MeetingEndedMessage
  | AudienceMessage
  | ReactionMessage
  | CameraMessage
  | MicStatusMessage
  | ChatServerMessage
  | RtcOfferMessage
  | RtcAnswerMessage
  | RtcIceMessage
  | RtcCloseMessage
  | ErrorMessage;

type Rec = Record<string, unknown>;
const isStr = (v: unknown) => typeof v === "string";
const isNum = (v: unknown) => typeof v === "number";
const isBool = (v: unknown) => typeof v === "boolean";
const isArr = (v: unknown) => Array.isArray(v);
const isObj = (v: unknown) => typeof v === "object" && v !== null;
const isStrOrNull = (v: unknown) => v === null || isStr(v);
const isPlainObj = (v: unknown) => isObj(v) && !isArr(v);
const isCountMap = (v: unknown) =>
  isObj(v) && !isArr(v) && Object.values(v as Rec).every((n) => isNum(n) && Number.isFinite(n));
const isStrArray = (v: unknown) => isArr(v) && (v as unknown[]).every(isStr);
const isStrMap = (v: unknown) =>
  isObj(v) && !isArr(v) && Object.values(v as Rec).every(isStr);
const isStrOrNullish = (v: unknown) => v === null || v === undefined || isStr(v);
const isActionItems = (v: unknown) =>
  isArr(v) &&
  (v as unknown[]).every(
    (i) => isObj(i) && isStr((i as Rec).task) && isStrOrNullish((i as Rec).owner) && isStrOrNullish((i as Rec).due),
  );
const isTimings = (v: unknown) =>
  isObj(v) && isNum((v as Rec).stt) && isNum((v as Rec).translate) && isNum((v as Rec).total);
const isParticipants = (v: unknown) =>
  isArr(v) &&
  (v as unknown[]).every(
    (p) => isObj(p) && isStr((p as Rec).participant_id) && isStr((p as Rec).name) && isStr((p as Rec).language),
  );

// Per type: the fields the UI reads and the check each must pass.
const FIELD_CHECKS: Record<string, Record<string, (v: unknown) => boolean>> = {
  joined: { participant_id: isStr, room_id: isStr, participants: isParticipants },
  participants: { participants: isParticipants },
  transcript: { utterance_id: isStr, speaker_name: isStr, language: isStr, text: isStr, ts: isNum },
  translation: {
    utterance_id: isStr,
    speaker_name: isStr,
    source_language: isStr,
    target_language: isStr,
    source_text: isStr,
    text: isStr,
    translated: isBool,
    ts: isNum,
  },
  caption_partial: {
    participant_id: isStr,
    name: isStr,
    language: isStr,
    utterance_id: isStr,
    text: isStr,
  },
  test_result: {
    utterance_id: isStr,
    language: isStr,
    text: isStr,
    translations: isStrMap,
    timings_ms: isTimings,
  },
  tts_audio: { utterance_id: isStr, mime_type: isStr, audio_b64: isStr },
  summary: { language: isStr, text: isStr, action_items: isStrArray },
  speaking: { participant_id: isStr, name: isStr, active: isBool },
  live_summary: { language: isStr, text: isStr, decisions: isStrArray, action_items: isActionItems, ts: isNum },
  answer: { question_id: isStr, language: isStr, text: isStr },
  meeting_ended: {},
  audience: { total: isNum, by_language: isCountMap },
  reaction: { counts: isCountMap },
  camera: { participant_id: isStr, on: isBool },
  mic: { participant_id: isStr, on: isBool },
  chat: {
    id: isStr,
    participant_id: isStr,
    name: isStr,
    source_language: isStr,
    original: isStr,
    text: isStr,
    target_language: isStr,
    translated: isBool,
    ts: isNum,
  },
  rtc_offer: { from: isStr, sdp: isStr },
  rtc_answer: { from: isStr, sdp: isStr },
  rtc_ice: { from: isStr, candidate: isPlainObj },
  rtc_close: { participant_id: isStr },
  error: { code: isStr, message: isStr, utterance_id: isStrOrNull },
};

/** Returns null for invalid JSON, a non-object, an unknown `type`, or a known type with missing or wrong-typed fields. */
export function parseServerMessage(raw: string): ServerMessage | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== "object" || data === null) return null;
  const rec = data as Rec;
  const checks = typeof rec.type === "string" && Object.hasOwn(FIELD_CHECKS, rec.type) ? FIELD_CHECKS[rec.type] : null;
  if (!checks) return null;
  for (const [field, ok] of Object.entries(checks)) {
    if (!ok(rec[field])) return null;
  }
  return data as ServerMessage;
}

/** How a client joins: a speaker (default), an audience viewer, or the projector stage. */
export type JoinRole = "speaker" | "viewer" | "stage";

export function buildJoinMessage(
  roomId: string,
  name: string,
  language: string,
  tts: boolean,
  role: JoinRole = "speaker",
): string {
  return JSON.stringify({
    type: "join",
    room_id: roomId,
    name,
    language,
    tts,
    // Only sent when set, so the speaker message stays exactly as before.
    ...(role === "viewer" ? { viewer: true } : {}),
    ...(role === "stage" ? { stage: true } : {}),
  });
}

export function buildReactMessage(emoji: string): string {
  return JSON.stringify({ type: "react", emoji });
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

/** The audio recorded so far of a sentence still being spoken (live partial caption). */
export function buildPartialAudioMessage(
  utteranceId: string,
  mimeType: string,
  audioB64: string,
  durationMs: number,
): string {
  return JSON.stringify({
    type: "partial_audio",
    utterance_id: utteranceId,
    mime_type: mimeType,
    audio_b64: audioB64,
    duration_ms: durationMs,
  });
}

/** The ready screen's test sentence: same audio fields as an utterance, plus what to translate into. */
export function buildTestUtteranceMessage(
  utteranceId: string,
  mimeType: string,
  audioB64: string,
  durationMs: number,
  language: string,
  targetLanguages: string[],
): string {
  return JSON.stringify({
    type: "test_utterance",
    utterance_id: utteranceId,
    mime_type: mimeType,
    audio_b64: audioB64,
    duration_ms: durationMs,
    language,
    target_languages: targetLanguages,
  });
}

export function buildEndMeetingMessage(): string {
  return JSON.stringify({ type: "end_meeting" });
}

export function buildSpeakingMessage(active: boolean): string {
  return JSON.stringify({ type: "speaking", active });
}

export function buildAskMessage(questionId: string, question: string): string {
  return JSON.stringify({ type: "ask", question_id: questionId, question });
}

/** Tell the room my camera is on or off (T-49). */
export function buildCameraMessage(on: boolean): string {
  return JSON.stringify({ type: "camera", on });
}

/** A chat message in my own language (T-60); the server translates it for everyone else. */
export function buildChatMessage(text: string): string {
  return JSON.stringify({ type: "chat", text: text.trim() });
}

/** Tell the room my microphone is on (hands-free listening) or off. */
export function buildMicMessage(on: boolean): string {
  return JSON.stringify({ type: "mic", on });
}

/** Switch my read-aloud (dubbed voice) on or off without rejoining. */
export function buildTtsMessage(on: boolean): string {
  return JSON.stringify({ type: "tts", on });
}

/** One signaling message for one participant (T-49), exactly in the wire format. */
export function buildRtcMessage(message: Exclude<CameraClientMessage, { type: "camera" }>): string {
  const channel = message.channel === "voice" ? { channel: "voice" } : {};
  if (message.type === "rtc_ice") {
    return JSON.stringify({ type: "rtc_ice", to: message.to, candidate: message.candidate, ...channel });
  }
  return JSON.stringify({ type: message.type, to: message.to, sdp: message.sdp, ...channel });
}

export function buildLeaveMessage(): string {
  return JSON.stringify({ type: "leave" });
}
