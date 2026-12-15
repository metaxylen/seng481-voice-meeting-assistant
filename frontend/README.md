# Frontend

Next.js (App Router) + TypeScript + Tailwind. Talks to the backend over one WebSocket (`docs/DESIGN.md` section 6).

```bash
npm install
npm run dev      # http://localhost:3000
npm run lint
npm test
npm run build
```

Copy `.env.local.example` to `.env.local` to change the backend URLs.

## Demo mode (no backend needed)

Open `http://localhost:3000/room/demo?demo=1`. A scripted conversation (`lib/demo.ts`) is fed through the same parser and reducer as live messages, so the room screen looks exactly like a real meeting. Tapping the microphone adds a mock line of your own. Demo mode is on in `npm run dev`; in a production build set `NEXT_PUBLIC_ENABLE_DEMO=1`.

## Layout

- `lib/protocol.ts`: message types and builders (wire format is snake_case).
- `lib/roomState.ts`: the reducer that turns server messages into UI state.
- `lib/useRoomSocket.ts`: owns the WebSocket; `lib/useDemoRoom.ts` is its scripted twin.
- `components/`: `JoinForm`, `RoomScreen` (the meeting stage: `Stage` tiles, `LiveCaption` lower third, `ControlBar`, `TranscriptDrawer`), `MicControl`, `ErrorBanner`.
