// Next.js only inlines literal `process.env.NEXT_PUBLIC_NAME` accesses,
// so never read these with a dynamic key.
export const BACKEND_WS_URL: string =
  process.env.NEXT_PUBLIC_BACKEND_WS_URL || "ws://localhost:8000/ws";

export const BACKEND_HTTP_URL: string =
  process.env.NEXT_PUBLIC_BACKEND_HTTP_URL || "http://localhost:8000";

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
