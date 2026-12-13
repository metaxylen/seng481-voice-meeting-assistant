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
- Recording on the phone and seeing the subtitle in another window: not tested. Someone should try it once before the demo.

## Afterwards

Stop both tunnels (Ctrl+C), delete `frontend/.env.local`, and set `ALLOWED_ORIGINS` back to `http://localhost:3000`. Anyone who knows a tunnel address can reach the app while it runs.
