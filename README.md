# Voice Translation Meeting Assistant

SENG 481 Introduction to Generative AI, Team 25. Assigned topic: "P01 | Voice translation assistant, this will be a meeting assistant".

A browser meeting room where everyone speaks their own language and reads live subtitles in theirs. Speech goes to Whisper (speech-to-text), the text goes to Meta NLLB-200 (translation), and every participant sees the subtitle in their own language with the speaker's name.

## Demo in five lines

1. Each person opens the app, enters a room name, a display name and their language (Turkish, English or German).
2. A person taps the microphone once and speaks; the browser cuts the speech into sentences at each pause.
3. The server transcribes the audio with Whisper and translates it with NLLB-200 into every other participant's language.
4. Everyone sees live subtitles in their own language with the speaker's name.
5. When the meeting ends, the room offers a transcript download and a short summary with action items. Optionally, translations are read aloud with one ElevenLabs voice.

**Try it without a team:** open the home page and click "Watch a live demo" (room `canli-demo`). Three virtual speakers (Serenay in Turkish, Mark in English, Lena in German) hold a short launch meeting from a saved recording that loops while someone is in the room: captions in your language, speaking indicators, read-aloud audio, the stage page (`/room/canli-demo/stage`) and the phone page (`/listen/canli-demo`) all work. Nothing is generated at replay time (no Whisper, NLLB or ElevenLabs call). The recording lives in `backend/app/demo/` and is rebuilt by hand with `python scripts/build_demo_recording.py`; `DEMO_ROOM_ENABLED=0` switches it off and `DEMO_ROOM_ID` renames the room.

The app does not carry voice between people: participants sit in the same room or use Zoom/Discord, and this app is the translation screen next to it.

![The meeting room: live captions with the speaker's name, the newest line large, and auto-detected highlights on the right](docs/screenshots/room-desktop.png)

Highlights (decisions, actions, questions, dates) pop out of the captions as they are said; see [docs/screenshots/highlights-live.gif](docs/screenshots/highlights-live.gif). More: [join page](docs/screenshots/join-desktop.png), [phone](docs/screenshots/room-phone.png), [recap](docs/screenshots/recap-desktop.png).

## Team

Semiha Çıtırkı, Serenay Kumandaveren, Zerda Güngör, Alparslan Kılınç, Doruk Bayram Kılıç, Yiğit Burak Çetin.

## Repo map

| Path | What it holds |
| --- | --- |
| [AGENTS.md](AGENTS.md) | Operating manual for AI coding agents: git, claiming tasks, rules, commands |
| [CLAUDE.md](CLAUDE.md) | Claude Code extras (imports AGENTS.md) |
| [docs/PLAN.md](docs/PLAN.md) | The task plan and progress table (the single place for task status) |
| [docs/DESIGN.md](docs/DESIGN.md) | Scope, architecture, WebSocket protocol, configuration |
| [docs/TECH-NOTES.md](docs/TECH-NOTES.md) | External facts with source links (install commands, models, limits) |
| `backend/` | FastAPI backend, Python (created by tasks T-01 and later) |
| `frontend/` | Next.js frontend, TypeScript (created by task T-03 and later) |
| `.claude/skills/` | Project skills for Claude Code ([notices](THIRD_PARTY_NOTICES.md)) |
| `.github/` | Pull request template and CI workflow |
| `.env.example` | Names of all environment variables (copy to `backend/.env`) |

## How to work on this project

Read [docs/PLAN.md](docs/PLAN.md): it lists every task with steps, tests and a check command. Pick a free task, claim it, build it on its own branch, open a pull request.

**If you use an AI agent, it reads [AGENTS.md](AGENTS.md) first.** Start your agent in this folder and say, in your own language, "start a session". It will check the repo state, tell you which tasks are free, and walk you through the Git steps.

## Prerequisites

Install these once. Versions come from the official docs listed in [docs/TECH-NOTES.md](docs/TECH-NOTES.md).

| Tool | Needed version | macOS | Windows (PowerShell) |
| --- | --- | --- | --- |
| Git | any recent | `brew install git` | `winget install --id Git.Git` |
| GitHub CLI (`gh`, optional but recommended) | any recent | `brew install gh` | `winget install --id GitHub.cli` |
| Python | 3.11 (PyTorch needs 3.11 or later; the Whisper package documents 3.8 to 3.11) | `brew install python@3.11` | `winget install --id Python.Python.3.11` |
| Node.js | 20.9 or later (Next.js minimum); the current LTS is fine | `brew install node` | `winget install --id OpenJS.NodeJS.LTS` |
| ffmpeg | not needed (faster-whisper bundles its decoder); only needed if you switch to the `openai-whisper` package | `brew install ffmpeg` | `choco install ffmpeg` or `scoop install ffmpeg` |

Homebrew is at <https://brew.sh>; installers for each tool are on their websites if you do not use a package manager: <https://git-scm.com/downloads>, <https://www.python.org/downloads/>, <https://nodejs.org/en/download>.

Then log in to GitHub once: `gh auth login` and follow the prompts.

Disk and download notes: the first run with real models downloads about 0.5 GB for Whisper `small` and about 2.5 GB for NLLB. Check you have at least 10 GB free (`df -h` on macOS). Tests and CI use mock models and download nothing.

## Quick start (after tasks T-01 and T-03 are done)

The repo is public, so anyone can clone it, but only collaborators can push. Accept the collaborator invitation (email, or https://github.com/notifications) before your first push; ask the repo owner if you have none. On Windows run every command in Git Bash (installed with Git for Windows).

```bash
git clone https://github.com/metaxylen/seng481-voice-meeting-assistant.git
cd seng481-voice-meeting-assistant

# Backend
cd backend
python3.11 -m venv .venv            # Git Bash on Windows: py -3.11 -m venv .venv
source .venv/bin/activate           # Git Bash on Windows: source .venv/Scripts/activate
pip install -r requirements-dev.txt
cp ../.env.example .env
uvicorn app.main:app --reload --port 8000

# Frontend (second terminal, from the repo root)
cd frontend
npm install
npm run dev                         # opens http://localhost:3000
```

With `MOCK_MODELS=1` (the default in `.env.example`) the app runs with fake transcripts and translations, so you can try the screens without downloads. For real speech translation set `MOCK_MODELS=0` and run `pip install -r requirements-models.txt` in the backend environment.

Microphone access works only on `localhost` or `https`, so open the app as `http://localhost:3000`. The demo runs on one laptop with two or three browser windows (normal, private, a second browser) and headphones; the optional task T-33 covers other devices.

To look at the room screen without a backend, open `http://localhost:3000/room/demo?demo=1` (development only). After someone presses End meeting the room accepts no new joins: use a new room name for the next meeting.

Demo day (backend, production frontend and a public tunnel in one command): `scripts/demo.sh`, see [docs/DEMO.md](docs/DEMO.md).

Troubleshooting: if port 8000 or 3000 is busy, start the backend with another `--port`, copy `frontend/.env.local.example` to `frontend/.env.local` and put that port in both URLs, and set `ALLOWED_ORIGINS` in `backend/.env` to the frontend address (for example `http://localhost:3100`); restart both. After opening a new terminal activate the virtual environment again; restart the backend after editing `backend/.env`; the first utterance is slow because models load; no GPU is needed.

## Several devices

The default demo uses one laptop. To let a phone or a second laptop join, run two Cloudflare quick tunnels and add `allowedDevOrigins` for the tunnel host. The exact steps, and what was tested, are in [docs/MULTI-DEVICE.md](docs/MULTI-DEVICE.md).

## Status

Progress lives in the table at the top of [docs/PLAN.md](docs/PLAN.md). Open questions (due date, grading deliverables, third language, who presents) are listed at the bottom of the same file.
