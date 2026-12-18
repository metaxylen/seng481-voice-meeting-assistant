// Automatic rejoin for the speaker room screen (the audience pages already do this in
// useViewerSocket). Pure helpers, so the retry rules are testable without a socket.
import { isFatalJoinError, reconnectDelayMs } from "@/lib/viewerState";

export { reconnectDelayMs };

/** Why the socket closed, as far as the screen knows. */
export type CloseContext = {
  /** The effect was cleaned up (room, name or language changed, or the page left). */
  disposed: boolean;
  /** The person pressed Leave. */
  leaving: boolean;
  /** The server refused the join or ended the meeting: retrying cannot help. */
  fatal: boolean;
};

/** True when a closed socket should be replaced by a new one after a short wait. */
export function shouldAutoReconnect(ctx: CloseContext): boolean {
  return !ctx.disposed && !ctx.leaving && !ctx.fatal;
}

/** Errors after which rejoining the same room as the same person can never work. */
export function isFatalRoomError(code: string): boolean {
  // `name_taken` right after a drop only means the server has not noticed the old socket
  // yet; handled by `isStaleNameError` while retrying.
  return isFatalJoinError(code) && code !== "name_taken";
}

/** A `name_taken` during an automatic rejoin: our own old connection, so wait and retry. */
export function isStaleNameError(code: string, retrying: boolean): boolean {
  return code === "name_taken" && retrying;
}
