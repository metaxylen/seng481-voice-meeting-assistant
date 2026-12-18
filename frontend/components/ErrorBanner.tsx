import { useEffect } from "react";
import { friendlyError, isPassingError } from "@/lib/errorMessages";
import type { ErrorMessage } from "@/lib/protocol";
import type { SocketStatus } from "@/lib/roomState";

type Props = {
  error: ErrorMessage | null;
  status: SocketStatus;
  /** The socket dropped and the screen is rejoining by itself (shows a small pill, not an alert). */
  reconnecting?: boolean;
  onDismiss: () => void;
  onReconnect: () => void;
};

const btn =
  "min-h-11 shrink-0 rounded-lg border border-line bg-surface px-4 text-base font-bold text-fg " +
  "transition-colors hover:border-muted";

// Flat bar with a coloured edge: red for a problem that needs you, amber for one passing sentence.
const bar = "flex items-center justify-between gap-3 rounded-lg border border-line border-l-4 bg-raised px-4 py-2 text-base text-fg";

/** How long a toast about one sentence (no_speech, stt_failed, ...) stays on screen. */
const PASSING_MS = 5000;

// In the room, `name_taken` only happens on a reconnect: the server has not dropped the old
// socket yet. `not_joined` means the server forgot us. Both are fixed by joining again.
const REJOIN_CODES = new Set(["name_taken", "not_joined"]);

function bannerText(error: ErrorMessage): string {
  if (error.code === "name_taken") {
    return "The server still sees your old connection. Wait a few seconds, then press Reconnect.";
  }
  return friendlyError(error.code);
}

export function ErrorBanner({ error, status, reconnecting = false, onDismiss, onReconnect }: Props) {
  const passing = error !== null && isPassingError(error.code);

  useEffect(() => {
    if (!passing) return;
    const id = setTimeout(onDismiss, PASSING_MS);
    return () => clearTimeout(id);
  }, [passing, error, onDismiss]);

  if (status === "closed") {
    return (
      <div
        role="alert"
        className={`${bar} border-l-danger`}
      >
        <p>Connection lost. Press Reconnect to join the room again.</p>
        <button type="button" onClick={onReconnect} className={btn}>
          Reconnect
        </button>
      </div>
    );
  }
  if (error) {
    const rejoin = REJOIN_CODES.has(error.code);
    return (
      <div
        role={passing ? "status" : "alert"}
        className={`${bar} ${passing ? "border-l-amber" : "border-l-danger"}`}
      >
        <p>{bannerText(error)}</p>
        <button type="button" onClick={rejoin ? onReconnect : onDismiss} className={btn}>
          {rejoin ? "Reconnect" : "Dismiss"}
        </button>
      </div>
    );
  }
  if (status === "connecting" && reconnecting) {
    return (
      <p
        role="status"
        className="mx-auto rounded-full border border-line border-l-4 border-l-amber bg-raised px-4 py-1.5 text-base text-fg"
      >
        Reconnecting&hellip;
      </p>
    );
  }
  if (status === "connecting") {
    return (
      <p role="status" className="rounded-lg border border-line px-4 py-2 text-base text-muted">
        Connecting to the server&hellip;
      </p>
    );
  }
  return null;
}
