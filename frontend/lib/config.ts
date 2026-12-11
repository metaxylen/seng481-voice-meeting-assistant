// Next.js only inlines literal `process.env.NEXT_PUBLIC_NAME` accesses,
// so never read these with a dynamic key.
export const BACKEND_WS_URL: string =
  process.env.NEXT_PUBLIC_BACKEND_WS_URL || "ws://localhost:8000/ws";

export const BACKEND_HTTP_URL: string =
  process.env.NEXT_PUBLIC_BACKEND_HTTP_URL || "http://localhost:8000";

// Shows the "Read translations aloud" checkbox on the join form (T-25).
export const TTS_ENABLED: boolean = true;

// Dev-only demo mode (`/room/demo?demo=1`) feeds fake subtitles without a backend.
// It is on in `npm run dev`; a production build needs NEXT_PUBLIC_ENABLE_DEMO=1.
export const DEMO_ENABLED: boolean =
  process.env.NODE_ENV !== "production" ||
  process.env.NEXT_PUBLIC_ENABLE_DEMO === "1";
