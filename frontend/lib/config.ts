// Next.js only inlines literal `process.env.NEXT_PUBLIC_NAME` accesses,
// so never read these with a dynamic key.
// Where the backend lives. An explicit NEXT_PUBLIC_* value always wins. Without one:
//  - `npm run dev` keeps talking to localhost:8000 (unchanged);
//  - a production build uses the page's own origin (`/ws`, `/health`, `/rooms/...`), so ONE
//    public address can serve the pages and the backend behind scripts/demo-proxy.mjs.
const SAME_ORIGIN = process.env.NODE_ENV === "production";

/** ws(s)://<host>/ws for a page address; pure so it can be tested. */
export function sameOriginWsUrl(protocol: string, host: string): string {
  return `${protocol === "https:" ? "wss:" : "ws:"}//${host}/ws`;
}

// The socket is only opened inside effects, i.e. in the browser, where `window` exists.
export const BACKEND_WS_URL: string =
  process.env.NEXT_PUBLIC_BACKEND_WS_URL ||
  (SAME_ORIGIN && typeof window !== "undefined"
    ? sameOriginWsUrl(window.location.protocol, window.location.host)
    : "ws://localhost:8000/ws");

// "" means a relative URL (`/rooms/...`): identical on the server render and in the browser.
export const BACKEND_HTTP_URL: string =
  process.env.NEXT_PUBLIC_BACKEND_HTTP_URL || (SAME_ORIGIN ? "" : "http://localhost:8000");

// Shows the "Read translations aloud" checkbox on the join form (T-25).
export const TTS_ENABLED: boolean = true;

// Optional TURN relay for camera video between different networks (T-49). Empty by default;
// a real credential lives only in your own .env.local, never in git or a log line.
export const TURN_URL: string = process.env.NEXT_PUBLIC_TURN_URL || "";
export const TURN_USERNAME: string = process.env.NEXT_PUBLIC_TURN_USERNAME || "";
export const TURN_CREDENTIAL: string = process.env.NEXT_PUBLIC_TURN_CREDENTIAL || "";

// Dev-only demo mode (`/room/demo?demo=1`) feeds fake subtitles without a backend.
// It is on in `npm run dev`; a production build needs NEXT_PUBLIC_ENABLE_DEMO=1.
export const DEMO_ENABLED: boolean =
  process.env.NODE_ENV !== "production" ||
  process.env.NEXT_PUBLIC_ENABLE_DEMO === "1";
