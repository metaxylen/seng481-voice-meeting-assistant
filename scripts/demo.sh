#!/usr/bin/env bash
# One-command demo-day start (macOS). From the repo root:
#
#   scripts/demo.sh            # public: backend + production frontend + proxy + Cloudflare tunnel
#   scripts/demo.sh --local    # no tunnel: phones on the same Wi-Fi / hotspot use http://<LAN IP>:<port>
#   scripts/demo.sh --skip-build   # reuse the last `next build` (same-origin build has no baked URLs)
#
# One public address serves the pages AND the backend (scripts/demo-proxy.mjs routes /ws, /health
# and /rooms/... to the backend, everything else to `next start`). Ctrl+C stops everything this
# script started; it never kills a process it did not start and fails loudly if a port is busy.
#
# Settings (environment, all optional):
#   PROXY_PORT=3000  NEXT_PORT=3010  BACKEND_PORT=8000   ports (demo-day defaults shown)
#   MOCK_MODELS=0  WHISPER_MODEL=small                    backend models (set MOCK_MODELS=1 to test)
#   DEMO_ROOM=canli-demo                                  room name printed in the URLs
#   DEMO_PYTHON=backend/.venv/bin/python                  python with the backend requirements
#   DEMO_ALLOW_DIRTY=1                                    start even with uncommitted changes
#   TUNNEL_TIMEOUT=90                                     seconds to wait for the tunnel per attempt
set -u

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT" || exit 1

PROXY_PORT="${PROXY_PORT:-3000}"
NEXT_PORT="${NEXT_PORT:-3010}"
BACKEND_PORT="${BACKEND_PORT:-8000}"
DEMO_ROOM="${DEMO_ROOM:-canli-demo}"
DEMO_PYTHON="${DEMO_PYTHON:-$ROOT/backend/.venv/bin/python}"
TUNNEL_TIMEOUT="${TUNNEL_TIMEOUT:-90}"
CLOUDFLARED="${CLOUDFLARED:-$(command -v cloudflared || echo "$HOME/.local/bin/cloudflared")}"

LOCAL=0
SKIP_BUILD=0
for arg in "$@"; do
  case "$arg" in
    --local) LOCAL=1 ;;
    --skip-build) SKIP_BUILD=1 ;;
    -h | --help) sed -n '2,20p' "$0"; exit 0 ;;
    *) echo "Unknown option: $arg (use --local, --skip-build)" >&2; exit 2 ;;
  esac
done

LOGDIR="$(mktemp -d "${TMPDIR:-/tmp}/demo-start.XXXXXX")"
PIDS=()
STOPPING=0

say() { printf '%s\n' "$*"; }
die() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }

kill_tree() { # kill_tree <pid>: only processes this script started (children of our own pids)
  local pid="$1" child
  for child in $(pgrep -P "$pid" 2>/dev/null); do kill_tree "$child"; done
  kill "$pid" 2>/dev/null
}

cleanup() {
  [ "$STOPPING" = 1 ] && return
  STOPPING=1
  say ""
  say "Stopping demo processes..."
  local pid
  for pid in "${PIDS[@]:-}"; do [ -n "$pid" ] && kill_tree "$pid"; done
  sleep 1
  for pid in "${PIDS[@]:-}"; do [ -n "$pid" ] && kill -9 "$pid" 2>/dev/null; done
  say "Stopped. Logs are in $LOGDIR"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

port_pid() { lsof -nP -iTCP:"$1" -sTCP:LISTEN -t 2>/dev/null | head -1; }

wait_http() { # wait_http <url> <seconds> <label>
  local url="$1" secs="$2" label="$3" i
  for ((i = 0; i < secs; i++)); do
    curl -fsS -m 3 -o /dev/null "$url" 2>/dev/null && return 0
    sleep 1
  done
  die "$label did not answer at $url within ${secs}s. Log folder: $LOGDIR"
}

lan_ips() {
  local iface ip
  for iface in en0 en1 en2 en3; do
    ip="$(ipconfig getifaddr "$iface" 2>/dev/null)" && [ -n "$ip" ] && echo "$ip"
  done
}

# ---------------------------------------------------------------- preflight
say "== Preflight"
if [ "${DEMO_ALLOW_DIRTY:-0}" != 1 ] && [ -n "$(git status --porcelain)" ]; then
  git status --short >&2
  die "git is not clean. Commit or stash first (or set DEMO_ALLOW_DIRTY=1)."
fi
say "commit: $(git rev-parse --short HEAD) on $(git rev-parse --abbrev-ref HEAD)"

for p in "$PROXY_PORT" "$NEXT_PORT" "$BACKEND_PORT"; do
  pid="$(port_pid "$p")"
  if [ -n "$pid" ]; then
    die "port $p is busy (pid $pid: $(ps -o comm= -p "$pid" 2>/dev/null)). This script does not kill other programs. Free it or set PROXY_PORT / NEXT_PORT / BACKEND_PORT."
  fi
done
[ "$PROXY_PORT" != "$NEXT_PORT" ] && [ "$PROXY_PORT" != "$BACKEND_PORT" ] && [ "$NEXT_PORT" != "$BACKEND_PORT" ] ||
  die "PROXY_PORT, NEXT_PORT and BACKEND_PORT must be three different ports."
command -v node >/dev/null || die "node is not installed."
[ -x "$DEMO_PYTHON" ] || die "backend python not found at $DEMO_PYTHON (create backend/.venv, see README, or set DEMO_PYTHON)."
if [ "$LOCAL" = 0 ] && [ ! -x "$CLOUDFLARED" ]; then
  die "cloudflared not found. Install it, or run with --local."
fi
[ -d frontend/node_modules ] || { say "Installing frontend dependencies (npm ci)..."; (cd frontend && npm ci >"$LOGDIR/npm-ci.log" 2>&1) || die "npm ci failed, see $LOGDIR/npm-ci.log"; }

# ---------------------------------------------------------------- proxy (comes first: the tunnel points at it)
say "== Proxy on port $PROXY_PORT"
PROXY_HOST=127.0.0.1
[ "$LOCAL" = 1 ] && PROXY_HOST=0.0.0.0
node scripts/demo-proxy.mjs --port "$PROXY_PORT" --next "$NEXT_PORT" --backend "$BACKEND_PORT" --host "$PROXY_HOST" \
  >"$LOGDIR/proxy.log" 2>&1 &
PIDS+=($!)

# ---------------------------------------------------------------- tunnel
PUBLIC_URL=""
TUNNEL_NOTE=""
TUNNEL_PID=""
LAST_URL=""
start_tunnel() { # start_tunnel <protocol-args...>; sets PUBLIC_URL when the tunnel registered
  local log="$LOGDIR/cloudflared.log" i url
  : >"$log"
  "$CLOUDFLARED" tunnel --no-autoupdate "$@" --url "http://127.0.0.1:$PROXY_PORT" >"$log" 2>&1 &
  TUNNEL_PID=$!
  PIDS+=("$TUNNEL_PID")
  for ((i = 0; i < 30; i++)); do
    url="$(grep -aEo 'https://[a-z0-9-]+\.trycloudflare\.com' "$log" | head -1)"
    [ -n "$url" ] && { PUBLIC_URL="$url"; LAST_URL="$url"; return 0; }
    kill -0 "$TUNNEL_PID" 2>/dev/null || return 1
    sleep 1
  done
  return 1
}

stop_tunnel() { [ -n "$TUNNEL_PID" ] && kill_tree "$TUNNEL_PID"; PUBLIC_URL=""; }

if [ "$LOCAL" = 0 ]; then
  say "== Tunnel (Cloudflare quick tunnel)"
  if start_tunnel; then :; else
    say "No tunnel address with the default protocol, retrying with --protocol http2..."
    stop_tunnel
    start_tunnel --protocol http2 || { stop_tunnel; PUBLIC_URL=""; }
  fi
  if [ -n "$PUBLIC_URL" ]; then say "tunnel address: $PUBLIC_URL"; else
    TUNNEL_NOTE="Cloudflare gave no tunnel address (see $LOGDIR/cloudflared.log)."
  fi
fi

# ---------------------------------------------------------------- backend
say "== Backend on port $BACKEND_PORT (MOCK_MODELS=${MOCK_MODELS:-0}, WHISPER_MODEL=${WHISPER_MODEL:-small})"
ORIGINS="http://localhost:$PROXY_PORT,http://127.0.0.1:$PROXY_PORT"
for ip in $(lan_ips); do ORIGINS="$ORIGINS,http://$ip:$PROXY_PORT"; done
[ -n "$PUBLIC_URL" ] && ORIGINS="$ORIGINS,$PUBLIC_URL"

(
  cd backend || exit 1
  export MOCK_MODELS="${MOCK_MODELS:-0}" WHISPER_MODEL="${WHISPER_MODEL:-small}" ALLOWED_ORIGINS="$ORIGINS"
  while true; do
    "$DEMO_PYTHON" -m uvicorn app.main:app --host 127.0.0.1 --port "$BACKEND_PORT" >>"$LOGDIR/backend.log" 2>&1
    echo "[demo.sh] backend exited, restarting in 2 s" >>"$LOGDIR/backend.log"
    sleep 2
  done
) &
BACKEND_PID=$!
PIDS+=("$BACKEND_PID")

# ---------------------------------------------------------------- frontend (production build)
say "== Frontend (production)"
# Empty values beat any frontend/.env.local, so the page talks to its own origin.
export NEXT_PUBLIC_BACKEND_WS_URL="" NEXT_PUBLIC_BACKEND_HTTP_URL=""
if [ "$SKIP_BUILD" = 1 ] && [ -d frontend/.next ]; then
  say "reusing the existing build (--skip-build)"
else
  say "building (about a minute; the backend warms up meanwhile)..."
  (cd frontend && npm run build >"$LOGDIR/build.log" 2>&1) || { tail -30 "$LOGDIR/build.log" >&2; die "frontend build failed, see $LOGDIR/build.log"; }
fi
(cd frontend && exec ./node_modules/.bin/next start -H 127.0.0.1 -p "$NEXT_PORT" >"$LOGDIR/next.log" 2>&1) &
PIDS+=($!)

# ---------------------------------------------------------------- wait until everything answers
say "== Waiting for the backend (models warm up here: first start can take minutes)"
for ((i = 0; i < 900; i++)); do
  curl -fsS -m 3 -o /dev/null "http://127.0.0.1:$BACKEND_PORT/health" 2>/dev/null && break
  if ! kill -0 "$BACKEND_PID" 2>/dev/null; then die "backend loop died, see $LOGDIR/backend.log"; fi
  sleep 1
done
curl -fsS -m 3 -o /dev/null "http://127.0.0.1:$BACKEND_PORT/health" || { tail -20 "$LOGDIR/backend.log" >&2; die "backend did not become healthy, see $LOGDIR/backend.log"; }
say "backend: up"
wait_http "http://127.0.0.1:$NEXT_PORT/" 60 "frontend"
say "frontend: up"
wait_http "http://127.0.0.1:$PROXY_PORT/health" 20 "proxy -> backend"
wait_http "http://127.0.0.1:$PROXY_PORT/" 20 "proxy -> frontend"
say "proxy: up (pages and backend on one port)"

if [ -n "$PUBLIC_URL" ]; then
  say "== Checking the tunnel from outside (DNS + /health)"
  ok=0
  for ((i = 0; i < TUNNEL_TIMEOUT; i += 3)); do
    if curl -fsS -m 5 -o /dev/null "$PUBLIC_URL/health" 2>/dev/null; then ok=1; break; fi
    sleep 3
  done
  if [ "$ok" = 0 ]; then
    # One more try with the other transport; a quick tunnel that never resolves is common.
    say "Tunnel address does not answer yet; restarting the tunnel with --protocol http2..."
    stop_tunnel
    if start_tunnel --protocol http2; then
      for ((i = 0; i < TUNNEL_TIMEOUT; i += 3)); do
        curl -fsS -m 5 -o /dev/null "$PUBLIC_URL/health" 2>/dev/null && { ok=1; break; }
        sleep 3
      done
    fi
  fi
  if [ "$ok" = 0 ]; then
    TUNNEL_NOTE="The tunnel address ${LAST_URL:-} did not resolve or answer within ${TUNNEL_TIMEOUT}s (Cloudflare quick tunnels are best effort)."
    stop_tunnel
  fi
fi

# ---------------------------------------------------------------- announce
ORIGIN="http://localhost:$PROXY_PORT"
[ -n "$PUBLIC_URL" ] && ORIGIN="$PUBLIC_URL"
say ""
say "=================================================================="
if [ "$LOCAL" = 1 ] || [ -z "$PUBLIC_URL" ]; then
  if [ "$LOCAL" = 0 ]; then
    say "NO PUBLIC TUNNEL: $TUNNEL_NOTE"
    say "Continuing in local mode. Phones must be on the same Wi-Fi or on your phone's hotspot"
    say "(connect the laptop to the hotspot). Or press Ctrl+C and run: scripts/demo.sh --local"
    say ""
  fi
  say "Speakers + stage (this laptop):"
  say "  join : http://localhost:$PROXY_PORT/"
  say "  stage: http://localhost:$PROXY_PORT/room/$DEMO_ROOM/stage"
  say "Audience phones (same network, HTTP is fine for listening):"
  LISTEN_URL=""
  for ip in $(lan_ips); do
    say "  http://$ip:$PROXY_PORT/listen/$DEMO_ROOM"
    LISTEN_URL="http://$ip:$PROXY_PORT/listen/$DEMO_ROOM"
  done
  [ -n "$LISTEN_URL" ] || say "  (no LAN address found: connect to Wi-Fi or a hotspot first)"
  say "Phone microphones need https, so speakers use the laptop (localhost) or the public address."
else
  say "PUBLIC ADDRESS: $PUBLIC_URL"
  say ""
  say "Open the stage FROM THE PUBLIC ADDRESS (its QR code uses the page's own address):"
  say "  join (speakers): $PUBLIC_URL/"
  say "  stage          : $PUBLIC_URL/room/$DEMO_ROOM/stage"
  say "  audience       : $PUBLIC_URL/listen/$DEMO_ROOM"
  LISTEN_URL="$PUBLIC_URL/listen/$DEMO_ROOM"
fi
if [ -n "${LISTEN_URL:-}" ]; then
  say ""
  say "Audience QR code:"
  if command -v qrencode >/dev/null 2>&1; then
    qrencode -t ANSIUTF8 "$LISTEN_URL"
  elif ! node scripts/demo-qr.mjs "$LISTEN_URL" 2>/dev/null; then
    say "  (QR unavailable) $LISTEN_URL"
  fi
fi
say "=================================================================="
say "Logs: $LOGDIR   |   Ctrl+C stops everything."

# Keep running; if the Cloudflare tunnel process dies, say so (quick tunnels are not permanent).
while true; do
  if [ -n "$PUBLIC_URL" ] && [ -n "$TUNNEL_PID" ] && ! kill -0 "$TUNNEL_PID" 2>/dev/null; then
    say "WARNING: the tunnel process stopped. Press Ctrl+C and start again, or switch to --local."
    PUBLIC_URL=""
  fi
  sleep 5
done
