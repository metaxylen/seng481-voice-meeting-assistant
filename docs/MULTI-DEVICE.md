# Several devices (T-33)

Tested on 2026-12-13 by Zerda Güngör.

## Devices

- Laptop: Windows 11, Git Bash, Python 3.11, Node 24, backend in mock mode (`MOCK_MODELS=1`).
- Phone: iPhone, Safari, on mobile data (5G), so not on the laptop's network.

## Commands that worked

1. Install the tunnel tool once: `winget install --id Cloudflare.cloudflared` (reopen Git Bash afterwards).
2. Start backend and frontend as in the README Quick start.
3. Two quick tunnels, each in its own terminal:

   ```bash
   cloudflared tunnel --url http://localhost:8000   # backend
   cloudflared tunnel --url http://localhost:3000   # frontend
   ```

   Each prints a `https://<words>.trycloudflare.com` address.
4. `frontend/.env.local`:

   ```text
   NEXT_PUBLIC_BACKEND_WS_URL=wss://<backend-tunnel-host>/ws
   NEXT_PUBLIC_BACKEND_HTTP_URL=https://<backend-tunnel-host>
   ```

5. `backend/.env`: `ALLOWED_ORIGINS=http://localhost:3000,https://<frontend-tunnel-host>`. Restart the backend.
6. Open `https://<frontend-tunnel-host>` on the phone.

## Problem found and fixed

The page loaded on the phone, but pressing Join room only reloaded the join page. Next.js 16 blocks dev-server JavaScript requested from another host, so the page never became interactive. Fix: `allowedDevOrigins: ["*.trycloudflare.com"]` in `frontend/next.config.ts`, then restart `npm run dev`. This setting only affects `npm run dev`.

## Result

- The join page loads on the phone through the tunnel: works.
- Joining room `demo-1` from the phone: works, the room screen shows "Connected". So the WebSocket passes through the quick tunnel (the open question in PLAN.md step 3).
- Subtitles across devices (2026-12-15, room `demo-2`, new tunnels, phone on Wi-Fi): works both ways. The phone (English) held the button and the laptop (Türkçe) showed "Telefon, EN → TR, [tr] mock transcript"; the laptop spoke and the phone showed "Laptop, TR → EN, [en] mock transcript". Mock models only, so the real transcription and translation were not part of this check.
- If a window shows "Connection lost" right after the servers are restarted, press Reconnect once the backend is up again (`/health` on the backend tunnel returns `{"status":"ok"}`); a "Bad Gateway" on that address means the backend is not running yet.

## Afterwards

Stop both tunnels (Ctrl+C), delete `frontend/.env.local`, and set `ALLOWED_ORIGINS` back to `http://localhost:3000`. Anyone who knows a tunnel address can reach the app while it runs.

## Camera video across networks (TURN)

Camera video (T-49) goes straight from one speaker's browser to the others and to the projector page. On one Wi-Fi this needs only STUN (`stun:stun.l.google.com:19302`, built in) and TURN stays empty. TURN is a relay server that carries the video when a direct path does not exist. Captions and translation never need it: they travel through the backend.

### When TURN is needed

- Speakers on different networks: one on mobile data, one on the hall Wi-Fi.
- Strict NATs or networks that block UDP between devices (public and hotel Wi-Fi with client isolation).
- How to tell: open the page with `?camdebug=1` and run `await window.__cameraDebug()` in the console. `candidateType: "relay"` means TURN carries the video, `host` is a direct local connection, `srflx` is direct through the router. If a tile stays on "Connecting" and the stage never gets a video, the direct path failed. Before blaming the code, test with every device on one phone hotspot (see "If nothing works" below).

### The three variables

| Variable | Meaning |
| --- | --- |
| `NEXT_PUBLIC_TURN_URL` | One url or several separated by commas, `turn:` or `turns:` |
| `NEXT_PUBLIC_TURN_USERNAME` | User name |
| `NEXT_PUBLIC_TURN_CREDENTIAL` | Password |

TURN is used only when all three are set. Put them in `frontend/.env.local` (never in git; `frontend/.env.local.example` lists the names with empty values) and restart `npm run dev`. `NEXT_PUBLIC_*` values are inlined at build time: after a change run `npm run build` again. They are sent to every browser that opens the page, so a credential here is visible to every visitor: use a throw-away account or a short-lived credential and delete it after the demo.

### Free options (read on the providers' own pages on 2026-12-18; check again before you rely on them)

- Metered Open Relay (https://www.metered.ca/tools/openrelay/): the page says the TURN server gives "20 GB of free TURN Usage every month" and that you sign up for a free account and get an API key; the REST API then returns the `iceServers` array (urls, username, credential) to copy into the three variables.
- Cloudflare Realtime TURN (https://developers.cloudflare.com/realtime/turn/): the page says it is "free of charge when used together with the Realtime SFU", otherwise "$0.05/real-time GB outbound". We have no SFU, so treat it as paid: do not use it without asking the team.
- Your own `coturn` on a free-tier VM: works, but is the most work. Not tried.

Status: **no TURN account was created and no relay candidate was produced by the agent that wrote this section** (creating an account is the team's decision, and the credential must not go into git). So the numbers above are what the providers' pages said, not something we measured. Whoever creates the account writes here: date, provider, the free GB shown on the dashboard, and the result of the check below.

### Check the server before the demo (Trickle ICE page)

1. Open https://webrtc.github.io/samples/src/content/peerconnection/trickle-ice/ (the page was reachable on 2026-12-18; it has the fields "STUN or TURN URI", "TURN username", "TURN password" and the buttons "Add Server" and "Gather candidates").
2. Remove the default server, enter the TURN url, user name and password, press **Add Server**, set IceTransports to `relay`, press **Gather candidates**.
3. A line with candidate type `relay` must appear. If only errors appear, the url, user name or password is wrong.
4. Never paste the credential into a chat, an issue or a screenshot.

### If nothing works

Put every device on the same Wi-Fi, or on one phone hotspot (devices on a hotspot reach each other). If that also fails, turn the cameras off (`V`): the translation demo does not need them (`docs/DEMO.md`, "Total camera failure live").
