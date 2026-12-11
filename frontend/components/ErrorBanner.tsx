import { useEffect } from "react";
import { friendlyError, isPassingError } from "@/lib/errorMessages";
import type { ErrorMessage } from "@/lib/protocol";
import type { SocketStatus } from "@/lib/roomState";

type Props = {
  error: ErrorMessage | null;
  status: SocketStatus;
  onDismiss: () => void;
  onReconnect: () => void;
};

const btn =
  "min-h-11 shrink-0 rounded-lg border border-fog/30 px-4 text-sm font-semibold transition-colors hover:bg-fog/10";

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

export function ErrorBanner({ error, status, onDismiss, onReconnect }: Props) {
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
        className="flex items-center justify-between gap-3 rounded-xl border border-rose/60 bg-rose/10 px-4 py-2 text-sm"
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
        className={
          "flex items-center justify-between gap-3 rounded-xl border px-4 py-2 text-sm " +
          (passing ? "border-amber/60 bg-amber/10" : "border-rose/60 bg-rose/10")
        }
      >
        <p>{bannerText(error)}</p>
        <button type="button" onClick={rejoin ? onReconnect : onDismiss} className={btn}>
          {rejoin ? "Reconnect" : "Dismiss"}
        </button>
      </div>
    );
  }
  if (status === "connecting") {
    return (
      <p role="status" className="rounded-xl border border-line px-4 py-2 text-sm text-fog-dim">
        Connecting to the server&hellip;
      </p>
    );
  }
  return null;
}
