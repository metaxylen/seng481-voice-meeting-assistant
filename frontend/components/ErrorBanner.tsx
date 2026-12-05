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

// Minimal version: T-20 replaces this with friendly texts per error code.
export function ErrorBanner({ error, status, onDismiss, onReconnect }: Props) {
  if (status === "closed") {
    return (
      <div
        role="alert"
        className="flex items-center justify-between gap-3 rounded-xl border border-rose/60 bg-rose/10 px-4 py-2 text-sm"
      >
        <p>Can&apos;t reach the server. Start the backend, then reconnect.</p>
        <button type="button" onClick={onReconnect} className={btn}>
          Reconnect
        </button>
      </div>
    );
  }
  if (error) {
    return (
      <div
        role="alert"
        className="flex items-center justify-between gap-3 rounded-xl border border-rose/60 bg-rose/10 px-4 py-2 text-sm"
      >
        <p>{error.message}</p>
        <button type="button" onClick={onDismiss} className={btn}>
          Dismiss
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
