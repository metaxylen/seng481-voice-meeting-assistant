import type { MicPhase } from "@/lib/useHandsFreeMic";
import type { RecorderState } from "@/lib/useRecorder";

/** One short sentence per server error `code` (DESIGN.md sections 6 and 11). */
const MESSAGES: Record<string, string> = {
  bad_message: "The server did not understand that message. Reload the page and try again.",
  not_joined: "You are not in the room any more. Press Reconnect to join again.",
  invalid_room_id: "Room names use letters, numbers, - and _ only, up to 40 characters.",
  invalid_name: "Use a name of 1 to 30 characters, without line breaks or other control characters.",
  name_taken: "Someone in this room already uses that name. Pick another one.",
  unsupported_language: "That language is not available. Pick another one.",
  room_full: "This room is full. Try another room name.",
  room_full_viewers: "The room is full right now. Wait a moment and try again.",
  audio_too_large: "That recording was too long. Keep each sentence under 30 seconds.",
  audio_empty: "That recording was empty. Turn the microphone on and speak.",
  no_speech: "Didn't catch that, try again.",
  stt_failed: "Something went wrong with that sentence.",
  translation_failed: "Something went wrong with that sentence.",
  meeting_ended: "This meeting has ended. Use a new room name for a new meeting.",
  summary_failed: "The summary could not be made. You can still download the transcript.",
  test_busy: "A test is already running. Wait for its answer.",
  test_limit: "That is the most tests this page allows. Reload the page to test again, or join now.",
  test_after_join: "The check only works before you join a room.",
  camera_limit: "The room already has 4 cameras on. Ask someone to turn theirs off first.",
  // Client-side code from useRoomSocket: the socket was down when the user spoke.
  not_sent: "Not sent: the connection is down. Reconnect and try again.",
};

const FALLBACK = "Something went wrong.";

/** The sentence the UI shows for an error `code`; unknown codes get a generic sentence. */
export function friendlyError(code: string): string {
  return Object.hasOwn(MESSAGES, code) ? MESSAGES[code] : FALLBACK;
}

/** The microphone problem to show under the microphone button, or null when there is none. */
export function recorderMessage(state: RecorderState | MicPhase): string | null {
  if (state === "denied") {
    return "Microphone blocked. Allow it in the browser address bar and tap the microphone again.";
  }
  if (state === "unsupported") {
    return "This browser cannot record audio. Use Chrome, Edge, Firefox or Safari.";
  }
  return null;
}

const JOIN_ERROR_CODES = new Set([
  "name_taken",
  "room_full",
  "unsupported_language",
  "invalid_room_id",
  "invalid_name",
  "meeting_ended",
]);

/** True for the errors a `join` can get: they belong under the join form, not in the room. */
export function isJoinErrorCode(code: string): boolean {
  return JOIN_ERROR_CODES.has(code);
}

/** sessionStorage key that carries a join error from the room page back to the join form. */
export const JOIN_ERROR_KEY = "meeting-join-error";

/** Errors about one sentence: they clear themselves after a few seconds. */
const PASSING_CODES = new Set([
  "no_speech",
  "audio_empty",
  "audio_too_large",
  "stt_failed",
  "translation_failed",
]);

/** True when the error is a short-lived toast rather than a problem the user must act on. */
export function isPassingError(code: string): boolean {
  return PASSING_CODES.has(code);
}

/** What the stage says while the socket is not open: the headline and one sentence under it. */
export type OfflineCopy = { title: string; body: string };

/**
 * The stage copy for a closed socket. When the server rejected the join and then closed the
 * connection, `error` holds the real reason, so the stage shows it instead of a generic "offline".
 * A passing error (one bad sentence) says nothing about why the socket closed and is ignored.
 */
export function offlineCopy(error: { code: string } | null, joined: boolean): OfflineCopy {
  if (error && !isPassingError(error.code)) {
    return { title: joined ? "You are offline." : "Could not join.", body: friendlyError(error.code) };
  }
  return {
    title: "You are offline.",
    body: "The room cannot be reached right now. Reconnect to see who is here and read the captions.",
  };
}
