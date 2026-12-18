# Voice Translation Meeting Assistant

SENG 481 Introduction to Generative AI, Team 25. Assigned topic: "P01 | Voice translation assistant, this will be a meeting assistant".

A browser meeting room where everyone speaks their own language and reads live subtitles in theirs (Turkish, English, German). The browser cuts speech into sentences, the server transcribes each one with Whisper (faster-whisper), translates it with Meta NLLB-200 once per target language, and every participant sees the caption in their own language with the speaker's name. It runs on a laptop CPU, with no GPU and no paid service required.

![The meeting room: newest caption large, speakers' camera tiles on top, dock with microphone, camera, assistant and end-meeting controls](docs/report/img/room.png)

## For graders: where to look

**Try it without a team:** open the home page and click "Watch a live demo" (room `canli-demo`). Five virtual speakers (Mark in English, Serenay in Turkish, Lena in German, Lucía in Spanish, Camille in French) hold a short launch meeting from a saved recording that loops while someone is in the room: captions in your language, speaking indicators, read-aloud audio, the stage page (`/room/canli-demo/stage`) and the phone page (`/listen/canli-demo`) all work. Nothing is generated at replay time (no Whisper, NLLB or ElevenLabs call). The recording lives in `backend/app/demo/` and is rebuilt by hand with `python scripts/build_demo_recording.py`; `DEMO_ROOM_ENABLED=0` switches it off and `DEMO_ROOM_ID` renames the room.

| What | Where |
| --- | --- |
| Written report (PDF, 11 pages) | [docs/report/report.pdf](docs/report/report.pdf) (source: [REPORT.md](docs/report/REPORT.md)) |
| Final report (.docx) | [docs/report/SENG481-Final-Report.docx](docs/report/SENG481-Final-Report.docx) |
| Presentation deck | [docs/presentation/](docs/presentation/) (HTML deck, PDF export and speaker notes) |
| Final presentation (.pptx) | [docs/presentation/SENG481-Meeting-Translate.pptx](docs/presentation/SENG481-Meeting-Translate.pptx) (15 slides plus a hidden backup-video slide, speaker notes, transitions; PDF copy next to it) |
| Launch trailer video | in the repo owner's local files (about 21 MB, not in git); it will be uploaded to the team drive |
| Evaluation: WER, BLEU, latency, 80-phone load test | [docs/EVALUATION.md](docs/EVALUATION.md) |
| Design: scope, architecture, WebSocket protocol, configuration | [docs/DESIGN.md](docs/DESIGN.md) |
| Real-model integration check (3 languages, 4 runs) | [docs/FINAL-CHECK.md](docs/FINAL-CHECK.md) |
| Demo script and checklist | [docs/DEMO.md](docs/DEMO.md) |
| Submission checklist: requirements against what is delivered, known gaps | [docs/submission-checklist.md](docs/submission-checklist.md) |

The app does not carry voice between people: participants sit in the same room or use Zoom/Discord, and this app is the translation screen next to it.

## Features

- **Live translated captions** in Turkish, English and German, with the speaker's name. With a Gemini key, translation uses Gemini and falls back to NLLB-200 automatically (better wording; about 1.8 to 3.2 s caption latency measured); without a key, NLLB on the laptop CPU gives a 740 ms median in our evaluation.
- **Hands-free microphone:** tap once, speak, and each sentence is cut at the pause and sent automatically.
- **Stage mode:** a projector page with giant captions in two languages, a QR code and a live audience counter.
- **Audience phones:** scan the QR code, pick a language, read along; tested with 80 simulated phones, limit 300 per room. Phones can send emoji reactions that show on the stage.
- **Live AI assistant:** a persistent card at the bottom right of the room on desktop with live notes, decisions and action items, and "ask the meeting" (Gemini; without a key the card says it needs one).
- **Dubbing:** translated sentences read aloud with a distinct ElevenLabs voice per speaker (optional, needs a key). Tested end to end with real ElevenLabs and Gemini keys on 2026-12-18; see the report, section 7.
- **Highlights, recap and analytics:** decisions, actions, questions and dates are picked out of the captions; the end screen has a summary, action items, talk time and pace.
- **Downloads:** transcript as TXT, SRT or VTT in any meeting language.
- **Camera video** between speakers and the stage (WebRTC, peer to peer).
- **Quality of life:** "who is speaking" indicators, caption size, search and copy, invite link, meeting clock, keyboard shortcuts, focus mode, phone layout down to 390 px.

## Run it in 2 commands (no model downloads, no keys)

This starts the whole app with fake speech-to-text and translation (`MOCK_MODELS=1`), so you can try every screen in a minute. You need Python 3.11 or later (use `python3` if `python3.11` is not on your PATH) and Node.js 20.9 or later (see [Prerequisites](#prerequisites)). Open two terminals in the repository root.

```bash
# terminal 1: backend on http://localhost:8000
cd backend && python3.11 -m venv .venv && source .venv/bin/activate && pip install -r requirements-dev.txt && cp ../.env.example .env && uvicorn app.main:app --port 8000
```

```bash
# terminal 2: frontend on http://localhost:3000
cd frontend && npm install && npm run dev
```

Then open <http://localhost:3000> in two browser windows (one normal, one private), join the same room with different names and languages, tap the microphone in one window, and the other shows a caption. With mock models the caption text is a placeholder ("[en] mock transcript"); the real translation needs the next section. To look at the room screen alone, without a backend, open <http://localhost:3000/room/demo?demo=1> (scripted fake meeting, development mode only).

**Demo day:** `scripts/demo.sh` starts the backend, the production frontend and a public tunnel in one command, and the pages reconnect by themselves if the connection drops (see [docs/DEMO.md](docs/DEMO.md)).

Microphone access works only on `localhost` or HTTPS. If port 8000 or 3000 is busy, see [Troubleshooting](#troubleshooting).

## Run with the real models

```bash
cd backend && source .venv/bin/activate
pip install -r requirements-models.txt
# in backend/.env set MOCK_MODELS=0 (and WHISPER_MODEL=small); then restart uvicorn
```

The first start downloads about 0.5 GB for Whisper `small` and about 2.5 GB for NLLB, then converts NLLB once to a 600 MB CTranslate2 model; keep 10 GB free. Both models are loaded and warmed up at start-up, so the first sentence is as fast as the rest. Optional keys in `backend/.env`: `GEMINI_API_KEY` (summary and assistant) and `ELEVENLABS_API_KEY` with `TTS_BACKEND=elevenlabs` (read-aloud and dubbing). All variable names are in [.env.example](.env.example) and [docs/DESIGN.md](docs/DESIGN.md) section 10.

## Tests

```bash
cd backend && MOCK_MODELS=1 python -m pytest -q && ruff check .    # 401 passed, 5 skipped
cd frontend && npm test && npm run lint && npm run build           # 421 tests in 45 files
```

CI (GitHub Actions) runs the same checks and a commit-message check on every pull request. The evaluation scripts (WER, BLEU, latency, load) are in `backend/eval/`; see [docs/EVALUATION.md](docs/EVALUATION.md).

## Team

Semiha Çıtırkı, Serenay Kumandaveren, Zerda Güngör, Alparslan Kılınç, Doruk Bayram Kılıç, Yiğit Burak Çetin. Per-person contributions are in section 8 of the [report](docs/report/REPORT.md). The team used AI coding agents for most of the code; the report says so in section 10.

## Repo map

| Path | What it holds |
| --- | --- |
| `backend/` | FastAPI backend (Python): WebSocket rooms, speech-to-text, translation, summary, TTS, `eval/` scripts, tests |
| `frontend/` | Next.js frontend (TypeScript): join, ready check, room, stage, audience page, recap |
| [docs/report/](docs/report/) | Written report (Markdown, HTML, PDF) and its figures |
| [docs/PLAN.md](docs/PLAN.md) | The task plan and progress table |
| [docs/TECH-NOTES.md](docs/TECH-NOTES.md) | External facts with source links (install commands, models, limits) |
| [docs/MULTI-DEVICE.md](docs/MULTI-DEVICE.md) | Joining from a phone or second laptop over Cloudflare tunnels |
| [AGENTS.md](AGENTS.md), [CLAUDE.md](CLAUDE.md) | Operating manual for AI coding agents |
| `.github/` | Pull request template and CI workflow |
| `.env.example` | Names of all environment variables (copy to `backend/.env`) |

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

## Troubleshooting

If port 8000 or 3000 is busy, start the backend with another `--port`, copy `frontend/.env.local.example` to `frontend/.env.local` and put that port in both URLs, and set `ALLOWED_ORIGINS` in `backend/.env` to the frontend address (for example `http://localhost:3100`); restart both. After opening a new terminal activate the virtual environment again; restart the backend after editing `backend/.env`. After someone presses End meeting the room accepts no new joins: use a new room name for the next meeting. With real models the very first start takes a few minutes (downloads and conversion); no GPU is needed.

## Several devices

To let a phone or a second laptop join, run two Cloudflare quick tunnels and add `allowedDevOrigins` for the tunnel host. The exact steps, and what was tested, are in [docs/MULTI-DEVICE.md](docs/MULTI-DEVICE.md).

## For contributors and AI agents

The repository is public, but only collaborators can push. Read [docs/PLAN.md](docs/PLAN.md): it lists every task with steps, tests and a check command. Pick a free task, claim it, build it on its own branch, open a pull request. **If you use an AI agent, it reads [AGENTS.md](AGENTS.md) first.** Start your agent in this folder and say "start a session". Progress lives in the table at the top of the plan; open items (who presents, team drive folder) are at its bottom. Project skills for Claude Code are in `.claude/skills/` ([notices](THIRD_PARTY_NOTICES.md)). Microphone, `localhost` and Windows notes: on Windows run every command in Git Bash.
