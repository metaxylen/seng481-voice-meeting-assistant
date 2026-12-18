# Implementation Plan: Voice Translation Meeting Assistant

> **For agentic workers:** read `AGENTS.md` first (git, claiming, PR rules). This file holds the tasks. Use the `test-driven-development` skill for backend tasks and the `verification-before-completion` skill before ticking any task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** a browser meeting room where each participant speaks (push-to-talk) in their own language and everyone reads live subtitles in theirs, with a transcript download and a short summary at the end.

**Architecture:** Next.js frontend records audio with `MediaRecorder` and talks to one FastAPI backend over one WebSocket per participant. The backend turns audio into text with Whisper (faster-whisper), translates with NLLB-200 (600M), fans the result out to the other participants, and keeps room state in memory. Optional last phase: ElevenLabs text-to-speech with one pre-made voice. Full details: [docs/DESIGN.md](DESIGN.md).

**Tech stack:** Python 3.11, FastAPI, uvicorn, pydantic, faster-whisper, transformers + PyTorch (NLLB), pytest, ruff; Node 20.9+ (22 works), Next.js (App Router) + TypeScript + Tailwind, vitest; GitHub Actions.

**Spec:** [docs/DESIGN.md](DESIGN.md). Facts and sources: [docs/TECH-NOTES.md](TECH-NOTES.md).

## Global constraints

Every task includes these implicitly.

- Everything written into the repo (code, comments, commits, docs) is English.
- No application secrets in git. `.env` is local, `.env.example` lists names only.
- Backend tests run with `MOCK_MODELS=1` by default (set in `backend/tests/conftest.py` from T-02). No test downloads a model unless it is marked `@pytest.mark.slow` and `RUN_SLOW=1` is set.
- Names (functions, message types, env vars, file paths) are exactly as written in DESIGN.md and in the Interfaces block of each task. If you need to rename one, change DESIGN.md and every task that mentions it in the same PR.
- Backend commands run from `backend/`: tests `python -m pytest -q`, lint `ruff check .`. Frontend commands run from `frontend/`: `npm run lint`, `npm test`, `npm run build`.
- UI: dark theme, no green accent, no plain white page, mobile first (390 px), readable subtitles.
- No database, no auth, no WebRTC, no voice cloning. Keep every file small and boring.

## Review focus

Inputs the spec implies but that are easy to forget. Each line names the task whose tests pin it.

1. Two participants with the same name in one room: second join is rejected with `name_taken` (T-08, T-09).
2. Empty or silent recording: `no_speech` error to the speaker only, room keeps working (T-10).
3. A participant disconnects in the middle of an utterance being processed: no crash, other participants still get the translation (T-10).
4. Three or more participants where two share a language: the translator runs once per distinct target language, same-language peers get `translated: false` (T-10).
5. Browser sends a MIME type the backend does not expect (Safari `audio/mp4`): decoding works or fails with `audio_empty`, never a server crash (T-05, T-10).
6. Joining a room whose meeting already ended: rejected with `meeting_ended` (T-09). Use a fresh room name for each meeting or rehearsal.
7. Idle rooms are removed after `ROOM_TTL_MINUTES`; rooms that still have people in them are never removed (T-08, T-09).
8. Model crash while transcribing: `stt_failed`, not `audio_empty` (T-10).

## How to use this plan

1. Run the session start protocol in `AGENTS.md` (git status, fetch, pull, read the progress table).
2. Pick a task whose status is `TODO` and whose dependencies are `DONE`. Prefer your own workstream, but any free task is fine.
3. Claim it: set the row to `IN PROGRESS` with your name, branch and today's date, commit `claim T-xx`, push to `main` (exact commands in `AGENTS.md`, "Claim a task").
4. Create the branch `task/T-xx-short-name` and tick the steps below the task as you go.
5. Run the task's verify command. The output must match the expected output.
6. Open a pull request, fill the template and tick the Definition of done boxes in the PR description. The PR does not edit this table.
7. After the PR is merged, set your row to `DONE` with a direct one-row push to `main` (same commands and retry as the claim), then pull `main`. The progress table is the only place that holds status; the task sections hold only the checkbox steps.

Workstreams are a suggestion so each person has a home area. People still claim tasks one by one, and one claimed task per person at a time.

| Workstream | Area | Tasks |
| --- | --- | --- |
| A | Speech-to-text and audio | T-05, T-13 |
| B | Translation | T-06, T-22 |
| C | Backend rooms and WebSocket | T-01, T-02, T-04, T-07, T-08, T-09, T-10, T-16, T-24 |
| D | Frontend UI | T-03, T-11, T-12, T-14, T-17, T-19, T-20, T-21, T-25, T-34 |
| E | Summary and text-to-speech | T-18, T-23 |
| F | Evaluation, report, demo | T-26, T-27, T-28, T-29, T-31 |
| All | Integration | T-15, T-30, T-33 |

## Progress table

Statuses: `TODO`, `IN PROGRESS`, `DONE`. Edit only your own row, and only with a direct one-row push to `main` (claim and DONE; exact commands in `AGENTS.md` section 2). Task pull requests never touch this table, so it cannot conflict.

Priority: **Must** = core pipeline, rooms, subtitles, transcript, CI, evaluation, report and demo. **Should** = summary and error handling. **Could** = UI polish, third language, text-to-speech, multi-device demo. When time runs short, drop Could first, then Should; TTS is the last phase on purpose.

| ID | Title | Phase | Priority | Depends on | Status | Owner | Branch | Last update |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| T-01 | Backend skeleton with health endpoint and pytest | 0 | Must | none | DONE | Alparslan | task/T-01-backend-skeleton | 2026-12-05 |
| T-02 | Settings and languages modules | 0 | Must | T-01 | DONE | Alparslan | task/T-01-backend-skeleton | 2026-12-05 |
| T-03 | Frontend skeleton, dark theme, lint, test, build | 0 | Must | none | DONE | Alparslan | task/T-03-frontend-skeleton | 2026-12-05 |
| T-04 | GitHub Actions CI | 0 | Must | T-01, T-03 | DONE | Alparslan | task/T-01-backend-skeleton | 2026-12-05 |
| T-05 | Transcriber interface, mock, faster-whisper | 1 | Must | T-02 | DONE | Alparslan | task/T-05-stt | 2026-12-05 |
| T-06 | Translator interface, mock, NLLB | 1 | Must | T-02 | DONE | Alparslan | task/T-06-translate | 2026-12-05 |
| T-07 | Protocol message models | 1 | Must | T-02 | DONE | Alparslan | task/T-01-backend-skeleton | 2026-12-05 |
| T-08 | In-memory rooms and RoomManager | 1 | Must | T-07 | DONE | Alparslan | task/T-08-rooms | 2026-12-05 |
| T-09 | WebSocket endpoint: join, leave, participants | 1 | Must | T-05, T-06, T-08 | DONE | Alparslan | task/T-09-websocket-join | 2026-12-06 |
| T-10 | Utterance pipeline wired to the WebSocket | 1 | Must | T-05, T-06, T-09 | DONE | Alparslan | task/T-10-utterance-pipeline | 2026-12-06 |
| T-11 | Frontend protocol types and useRoomSocket | 1 | Must | T-03, T-07 | DONE | Alparslan | task/T-03-frontend-skeleton | 2026-12-05 |
| T-12 | Frontend join screen | 1 | Must | T-11 | DONE | Alparslan | task/T-03-frontend-skeleton | 2026-12-05 |
| T-13 | Frontend push-to-talk recorder | 1 | Must | T-03 | DONE | Alparslan | task/T-03-frontend-skeleton | 2026-12-05 |
| T-14 | Frontend room screen with live subtitles | 1 | Must | T-11, T-12, T-13 | DONE | Alparslan | task/T-03-frontend-skeleton | 2026-12-05 |
| T-15 | MVP integration check | 1 | Must | T-10, T-14 | DONE | Alparslan | task/T-15-mvp-check | 2026-12-06 |
| T-33 | Optional: demo on several devices over HTTPS | 2 | Could | T-15 | DONE | Zerda Güngör | task/T-33-multi-device | 2026-12-14 |
| T-16 | Transcript store and download endpoint | 2 | Must | T-10 | DONE | Alparslan | task/T-16-transcript-download | 2026-12-06 |
| T-17 | Frontend transcript download link | 2 | Must | T-14, T-16 | DONE | Alparslan | task/T-17-transcript-link | 2026-12-06 |
| T-18 | Summary backend and end_meeting handling | 2 | Should | T-16 | DONE | Alparslan | task/T-18-summary-end-meeting | 2026-12-06 |
| T-19 | Frontend end-of-meeting screen with summary | 2 | Should | T-17, T-18 | DONE | Alparslan | task/T-19-meeting-ended-panel | 2026-12-11 |
| T-20 | Frontend error handling and reconnect | 2 | Should | T-14 | DONE | Yiğit Burak Çetin | task/T-20-error-handling | 2026-12-10 |
| T-21 | Frontend visual polish | 2 | Could | T-14 | DONE | Semiha Çıtırkı | task/T-21-visual-polish  | 2026-12-11|
| T-22 | Enable a third language (bonus) | 2 | Could | T-10, T-12 | DONE | Semiha Çıtırkı | task/T-22-third-language | 2026-12-11 |
| T-23 | Synthesizer interface, mock, ElevenLabs | 3 | Could | T-02 | DONE | Doruk Bayram Kılıç | task/T-23-tts-synthesizer | 2026-12-11 |
| T-24 | TTS wiring: tts flag and tts_audio message | 3 | Could | T-10, T-23 | DONE | Doruk Bayram Kılıç | task/T-24-tts-wiring | 2026-12-11 |
| T-25 | Frontend read-aloud toggle and audio playback | 3 | Could | T-14, T-24 | DONE | Doruk Bayram Kılıç | task/T-25-read-aloud | 2026-12-11 |
| T-26 | Evaluation: WER script and recorded test set | 4 | Must | T-05 | DONE | Alparslan | task/T-26-wer-eval | 2026-12-13 |
| T-27 | Evaluation: BLEU script and sentence set | 4 | Must | T-06 | DONE | Serenay Kumandaveren | task/T-27-bleu-eval | 2026-12-11 |
| T-28 | Evaluation: latency measurement | 4 | Must | T-10, T-26 | DONE | Alparslan | task/T-28-latency-eval | 2026-12-13 |
| T-29 | Evaluation report: table and slide | 4 | Must | T-26, T-27, T-28 | DONE | Alparslan | task/T-29-evaluation-report | 2026-12-13 |
| T-30 | Final integration test with real models | 5 | Must | T-15, T-19 | DONE | Alparslan | task/T-30-final-check | 2026-12-13 |
| T-31 | Demo script, slides outline, demo-day checklist | 5 | Must | T-30, T-29 | DONE | Alparslan | task/T-31-demo | 2026-12-13 |
| T-35 | Hands-free microphone (tap to listen, auto sentence cut) | 6 | Must | T-14 | DONE | Alparslan | fix/hands-free-room | 2026-12-15 |
| T-36 | Home and join screen redesign | 6 | Must | T-21 | DONE | Alparslan | fix/join-redesign | 2026-12-15 |
| T-37 | Room screen redesign from real products | 6 | Must | T-21 | DONE | Alparslan | fix/room-design | 2026-12-15 |
| T-38 | Faster translation (target under 2 s per sentence) | 6 | Must | T-10 | DONE | Alparslan | fix/faster-translation | 2026-12-15 |
| T-39 | Stage mode: projector screen with giant live captions and live audience counter | 6 | Must | T-37 | DONE | Alparslan | fix/audience-stage | 2026-12-15 |
| T-40 | The whole audience joins from their phones (QR, 80 people) | 6 | Must | T-33 | DONE | Alparslan | fix/audience-stage | 2026-12-15 |
| T-41 | Live AI meeting assistant panel | 6 | Should | T-18 | IN PROGRESS | Zerda Güngör | task/T-41-ai-assistant | 2026-12-16 |
| T-42 | "Who is talking" live indicators | 6 | Should | T-35 | DONE | Zerda Güngör | task/T-42-speaking-indicator | 2026-12-15 |
| T-43 | Meeting analytics on the recap (talk time, languages, pace) | 6 | Should | T-19 | DONE | Alparslan | fix/recap-analytics | 2026-12-15 |
| T-44 | Live emoji reactions from phones on the stage | 6 | Should | T-39, T-40 | DONE | Alparslan | fix/audience-stage | 2026-12-15 |
| T-45 | Dubbing mode: each speaker heard in a distinct translated voice | 6 | Could | T-25 | DONE | Zerda Güngör | task/T-45-dubbing | 2026-12-15 |
| T-46 | Launch trailer video for the demo opening | 6 | Should | T-36, T-37 | IN PROGRESS | Alparslan | - | 2026-12-15 |
| T-47 | Subtitle file download (.srt and .vtt) | 6 | Could | T-16, T-19 | DONE | Semiha Çıtırkı | task/T-47-subtitle-download | 2026-12-18 |
| T-48 | Live meeting clock in the room header | 6 | Could | T-37 | DONE | Semiha Çıtırkı | task/T-48-meeting-clock | 2026-12-18 |
| T-49 | Live camera video between speakers (WebRTC) | 6 | Must | T-37, T-42 | TODO | - | - | 2026-12-18 |

## Phases and parallel work

| Phase | Goal | Can run in parallel |
| --- | --- | --- |
| 0 Setup | Both skeletons build; CI is green without models | T-01 and T-03 start together; T-02 after T-01; T-04 after both |
| 1 MVP | Record, transcribe, translate, show subtitles in one room | After T-02: T-05, T-06, T-07 in parallel. After T-07: T-08. T-09 needs T-05, T-06 and T-08. Frontend T-11 (after T-03, T-07), T-13 (after T-03) in parallel with backend work. T-10 needs T-09. T-14 needs T-11, T-12, T-13. Then T-15. |
| 2 Meeting features | Multi-user polish, transcript, summary, errors | T-16 then T-18 (backend); T-20, T-21, T-22 can run any time after their dependencies, in parallel with T-16/T-18; T-17 follows T-16 and T-19 follows T-17 and T-18; T-33 (optional) after T-15 |
| 3 Text-to-speech | ElevenLabs read-aloud | T-23 can start right after T-02, even during Phase 1; T-24 after T-10; T-25 after T-24 |
| 4 Evaluation | WER, BLEU, latency, report | T-26, T-27 start as soon as T-05 and T-06 are DONE; T-28 after T-10 and T-26; T-29 last |
| 5 Demo | Integration test, script, checklist, rehearsal | T-30, then T-31 |
| 6 Wow | What the 80 people in the room see and use: the audience joins on their phones, giant captions on the projector, live reactions, an AI assistant | T-35 to T-38 run now; T-39, T-40, T-41, T-43 start any time (new files, plug-in notes); T-42 after T-35; T-44 after T-39 and T-40; T-45 any time; T-49 after T-37 and T-42; T-46 last |

Interface summary used by many tasks (details in each task):

- Backend modules: `config.get_settings`, `languages.get_language`, `protocol.parse_client_message`, `rooms.RoomManager`, `stt.get_transcriber`, `translate.get_translator`, `pipeline.process_utterance`, `summary.summarize_meeting`, `tts.get_synthesizer`, `services.build_services`.
- WebSocket message types: `join`, `utterance`, `end_meeting`, `leave` (client); `joined`, `participants`, `transcript`, `translation`, `tts_audio`, `summary`, `meeting_ended`, `error` (server).

---

## Phase 0: Repo setup and skeletons

### T-01: Backend skeleton with health endpoint and pytest

**Goal:** a FastAPI app that starts, answers `GET /health`, and has a working pytest and ruff setup.

**Depends on:** none. **Workstream:** C.

**Files:**
- Create: `backend/app/__init__.py` (empty), `backend/app/main.py`
- Create: `backend/requirements.txt`, `backend/requirements-dev.txt`, `backend/requirements-models.txt`, `backend/requirements-eval.txt`
- Create: `backend/pytest.ini`, `backend/ruff.toml`, `backend/tests/__init__.py` (empty), `backend/tests/test_health.py`

**Interfaces:**
- Produces: `app.main.create_app() -> FastAPI` and module-level `app = create_app()`. Route `GET /health` returns `{"status": "ok"}`.
- Produces: pytest marker `slow` (registered in `pytest.ini`).
- Files content: `requirements.txt` = `fastapi`, `uvicorn[standard]`, `pydantic-settings`; `requirements-dev.txt` = `-r requirements.txt`, `pytest`, `httpx`, `ruff`, `jiwer`, `sacrebleu` (the two small evaluation libraries, so the evaluation unit tests run in CI without the model packages); `requirements-models.txt` = `faster-whisper`, `transformers`, `torch`, `sentencepiece`; `requirements-eval.txt` = `-r requirements-models.txt`, `sacrebleu`, `jiwer`. Pin nothing yet; T-04 or a later task may pin after CI is green.

- [ ] **Step 1:** Create a virtual environment and install: `cd backend && python3.11 -m venv .venv && source .venv/bin/activate && pip install -r requirements-dev.txt`. On Windows run this in Git Bash with `py -3.11 -m venv .venv` and `source .venv/Scripts/activate`.
- [ ] **Step 2:** Write the failing test `test_health_returns_ok` in `backend/tests/test_health.py` (see Tests). Run it, see it fail with `ImportError` or `ModuleNotFoundError`.
- [ ] **Step 3:** Implement `create_app()` in `backend/app/main.py` with the `/health` route.
- [ ] **Step 4:** Add `pytest.ini` (`[pytest]`, `testpaths = tests`, `markers = slow: needs real models, run with RUN_SLOW=1`) and `ruff.toml` (`line-length = 100`).
- [ ] **Step 5:** Run tests and lint, see them pass.
- [ ] **Step 6:** Start the server by hand and open `/health`: `uvicorn app.main:app --port 8000`.

**Tests:** in `backend/tests/test_health.py`:
- `test_health_returns_ok`: `TestClient(create_app()).get("/health")` has `status_code == 200` and `json() == {"status": "ok"}`.

**Verify:** `cd backend && python -m pytest -q && ruff check .`
Expected: `1 passed` and `All checks passed!`.

**Definition of done:**
- [ ] Verify command passes.
- [ ] `uvicorn app.main:app --port 8000` serves `http://localhost:8000/health` with `{"status":"ok"}`.
- [ ] `backend/.venv/` is not tracked by git (`git status` shows nothing for it).
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** running pytest from the repo root (run it from `backend/`); forgetting `backend/__init__`-style empty files so imports fail; using Python 3.14, which some model packages may not support yet (use 3.11).

### T-02: Settings and languages modules

**Goal:** one place that reads every environment variable from DESIGN.md section 10 and one table of supported languages.

**Depends on:** T-01. **Workstream:** C.

**Files:**
- Create: `backend/app/config.py`, `backend/app/languages.py`, `backend/tests/conftest.py`, `backend/tests/test_config.py`, `backend/tests/test_languages.py`
- Create: `.env.example` is already in the repo root; extend it only if a name is missing.

**Interfaces:**
- Produces in `app/config.py`: `class Settings(BaseSettings)` with one field per backend variable in DESIGN.md section 10, using the same lowercase names (`backend_host`, `backend_port`, `allowed_origins`, `supported_languages`, `max_participants`, `max_audio_bytes`, `max_utterance_seconds`, `room_ttl_minutes`, `model_concurrency`, `mock_models`, `whisper_backend`, `whisper_model`, `whisper_device`, `whisper_compute_type`, `translator_backend`, `nllb_model`, `nllb_device`, `summary_backend`, `gemini_api_key`, `gemini_model`, `tts_backend`, `elevenlabs_api_key`, `elevenlabs_voice_id`, `elevenlabs_model_id`). `Settings` reads a local `.env`. Properties: `allowed_origins_list -> list[str]`, `supported_language_codes -> list[str]`.
- Produces: `get_settings() -> Settings` cached with `functools.lru_cache`; tests call `get_settings.cache_clear()`.
- Produces in `app/languages.py`: `@dataclass(frozen=True) class Language: code: str; name: str; nllb: str; whisper: str`; `LANGUAGES: dict[str, Language]` with `tr` (`tur_Latn`), `en` (`eng_Latn`), `de` (`deu_Latn`), `fr` (`fra_Latn`), `es` (`spa_Latn`); `class UnsupportedLanguage(ValueError)`; `get_language(code: str) -> Language`; `enabled_languages(settings: Settings) -> list[Language]`.
- Produces in `conftest.py`: an autouse fixture that sets `MOCK_MODELS=1` and clears `get_settings` cache before and after each test, and a `pytest_collection_modifyitems` hook that skips every test marked `slow` unless the environment variable `RUN_SLOW=1` is set (T-05 and T-06 rely on it; they do not add their own).

- [ ] **Step 1:** Write the failing tests (see Tests). Run, see them fail.
- [ ] **Step 2:** Implement `Settings` with the defaults from DESIGN.md section 10.
- [ ] **Step 3:** Implement `languages.py`.
- [ ] **Step 4:** Add the `conftest.py` fixture and the `slow` skip hook.
- [ ] **Step 5:** Run all tests and lint.

**Tests:**
- `test_defaults_match_design`: with a clean environment, `Settings().max_participants == 6`, `whisper_model == "small"`, `nllb_model == "facebook/nllb-200-distilled-600M"`, `supported_language_codes == ["tr", "en"]`, `tts_backend == "off"`.
- `test_env_override`: `monkeypatch.setenv("MAX_PARTICIPANTS", "3")` then `Settings().max_participants == 3`.
- `test_allowed_origins_list_splits_commas`: `"http://a,http://b"` becomes two items.
- `test_get_language_known`: `get_language("tr").nllb == "tur_Latn"` and `get_language("en").nllb == "eng_Latn"`.
- `test_get_language_unknown_raises`: `pytest.raises(UnsupportedLanguage)` for `"xx"`.
- `test_enabled_languages_follows_settings`: with `SUPPORTED_LANGUAGES=tr,en,de`, codes are `["tr","en","de"]`.
- `test_slow_tests_are_skipped_without_flag` (in `tests/test_config.py`): run `pytest --collect-only -q` on a temporary test file with a `@pytest.mark.slow` test via `pytester` or a subprocess with `RUN_SLOW` unset, and assert the test is reported as skipped.

**Verify:** `cd backend && python -m pytest -q tests/test_config.py tests/test_languages.py`
Expected: `7 passed`.

**Definition of done:**
- [ ] Verify command passes, full `python -m pytest -q` and `ruff check .` pass.
- [ ] Every variable in DESIGN.md section 10 exists in `Settings` and in `.env.example`.
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** naming a field differently from the env var (pydantic maps `MAX_PARTICIPANTS` to `max_participants` automatically, so keep the same words); letting a stale cached `Settings` leak between tests (use the fixture).

### T-03: Frontend skeleton, dark theme, lint, test, build

**Goal:** a Next.js + TypeScript + Tailwind app in `frontend/` with a dark theme, ESLint, vitest and a passing production build.

**Depends on:** none. **Workstream:** D.

**Files:**
- Create: everything under `frontend/` via `create-next-app`; then modify `frontend/app/layout.tsx`, `frontend/app/globals.css`, `frontend/app/page.tsx`
- Create: `frontend/vitest.config.ts`, `frontend/lib/config.ts`, `frontend/lib/config.test.ts`, `frontend/.env.local.example`
- Modify: `frontend/package.json` (add `"test": "vitest run"`)

**Interfaces:**
- Produces: `lib/config.ts` exports `BACKEND_WS_URL: string` (from `NEXT_PUBLIC_BACKEND_WS_URL`, default `ws://localhost:8000/ws`) and `BACKEND_HTTP_URL: string` (from `NEXT_PUBLIC_BACKEND_HTTP_URL`, default `http://localhost:8000`). It also exports `TTS_ENABLED: boolean = false` (T-25 sets it to `true`).
- Produces: npm scripts `dev`, `build`, `lint`, `test`.

- [ ] **Step 1:** From the repo root run `npx create-next-app@latest frontend --yes`. The docs say `--yes` accepts the recommended defaults: TypeScript, ESLint, Tailwind CSS, App Router, no `src/` directory, import alias `@/*`. This plan uses that layout: `frontend/app`, `frontend/components`, `frontend/lib`.
- [ ] **Step 2:** `create-next-app` also writes its own `frontend/AGENTS.md`. Keep it (it is a nested file for the `frontend/` folder; the root `AGENTS.md` still applies).
- [ ] **Step 3:** `cd frontend && npm install --save-dev vitest` and add the `"test": "vitest run"` script and `vitest.config.ts` (environment `node`, alias `@` to `.`).
- [ ] **Step 4:** Write the failing test `config.test.ts` (see Tests), then implement `lib/config.ts`.
- [ ] **Step 5:** Set a dark theme in `globals.css` and `layout.tsx`: page background `#0b0d14`, text `#e8eaf2`, accent violet `#8b5cf6`, `color-scheme: dark`. No green. Replace the starter `page.tsx` content with a heading "Meeting Translate".
- [ ] **Step 6:** Create `frontend/.env.local.example` with the two `NEXT_PUBLIC_` names from DESIGN.md section 10.
- [ ] **Step 7:** Run `npm run lint`, `npm test`, `npm run build`.

**Tests:** in `lib/config.test.ts`:
- `defaults to localhost websocket`: with no env, `BACKEND_WS_URL === "ws://localhost:8000/ws"`.
- `defaults to localhost http`: `BACKEND_HTTP_URL === "http://localhost:8000"`.

**Verify:** `cd frontend && npm run lint && npm test && npm run build`
Expected: lint prints no errors, `2 passed`, build ends with a route table listing `/`.

**Definition of done:**
- [ ] Verify command passes.
- [ ] `npm run dev` shows a dark page at `http://localhost:3000`, not white.
- [ ] `frontend/node_modules/` and `frontend/.next/` are not tracked.
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** committing `node_modules`; leaving the default light-mode starter page; using an older Node than 20.9; reading `process.env.NEXT_PUBLIC_*` with a dynamic key (Next.js only inlines literal `process.env.NEXT_PUBLIC_NAME` accesses).

### T-04: GitHub Actions CI

**Goal:** every pull request runs backend tests plus lint and frontend lint, tests and build, without downloading any model.

**Depends on:** T-01, T-03. **Workstream:** C.

**Files:**
- Create: `.github/workflows/ci.yml`

**Interfaces:**
- Produces: two jobs named `backend` and `frontend`, triggered on `pull_request` and on `push` to `main`.

- [ ] **Step 1:** Write `ci.yml`. Job `backend`: `actions/checkout`, `actions/setup-python` with `python-version: "3.11"`, `pip install -r backend/requirements-dev.txt`, then `cd backend && ruff check . && python -m pytest -q` with `MOCK_MODELS: "1"` in `env`. Job `frontend`: checkout, `actions/setup-node` with `node-version: 22` and npm cache on `frontend/package-lock.json`, then `cd frontend && npm ci && npm run lint && npm test && npm run build`.
- [ ] **Step 2:** Open a PR from a branch and watch the Actions tab until both jobs are green.
- [ ] **Step 3:** Break a test on purpose on a scratch branch to confirm CI goes red, then delete that branch.

**Tests:** the workflow itself is the test. Local pre-check: `python3 -c "import yaml,sys; yaml.safe_load(open('.github/workflows/ci.yml'))"` (needs `pip install pyyaml`) prints nothing.

**Verify:** `gh run list --workflow ci.yml --limit 1`
Expected: the latest run shows `completed` and `success`.

**Definition of done:**
- [ ] Both jobs green on a real PR.
- [ ] CI does not install `requirements-models.txt` and downloads no model.
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** installing `requirements-models.txt` in CI (multi-GB, slow); forgetting `package-lock.json` is required for `npm ci`; YAML indentation errors.

## Phase 1: MVP pipeline

### T-05: Transcriber interface, mock, faster-whisper

**Goal:** turn audio bytes into text through one interface, with a fast mock for tests and a real faster-whisper implementation.

**Depends on:** T-02. **Workstream:** A.

**Files:**
- Create: `backend/app/stt.py`, `backend/tests/test_stt.py`, `backend/tests/fixtures/silence.wav` (generated in step 1), `backend/tests/test_stt_slow.py`

**Interfaces:**
- Produces in `app/stt.py`:
  - `@dataclass class TranscriptResult: text: str; language: str; duration_s: float`
  - `class AudioDecodeError(Exception)`
  - `class Transcriber(Protocol): def transcribe(self, audio: bytes, mime_type: str, language: str) -> TranscriptResult`
  - `class MockTranscriber`: returns `TranscriptResult(text="mock transcript", language=language, duration_s=1.0)` for non-empty audio; returns `text=""` when `audio == b"silence"`; raises `AudioDecodeError` when `audio == b""`.
  - `class FasterWhisperTranscriber(model_size: str, device: str, compute_type: str)`: loads `faster_whisper.WhisperModel` lazily on first call; `transcribe` wraps the bytes in `io.BytesIO`, calls `model.transcribe(buffer, language=language, vad_filter=True, beam_size=5)`, joins segment texts with spaces and strips. Wraps any decode failure in `AudioDecodeError`.
  - `get_transcriber(settings: Settings) -> Transcriber`: `MockTranscriber()` if `settings.mock_models` or `settings.whisper_backend == "mock"`, else `FasterWhisperTranscriber(settings.whisper_model, settings.whisper_device, settings.whisper_compute_type)`.
- Consumed later by: `pipeline.process_utterance` (T-10), eval scripts (T-26).

- [ ] **Step 1:** Generate a 1-second silent WAV fixture without extra libraries: `python3 -c "import wave; w=wave.open('backend/tests/fixtures/silence.wav','wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(16000); w.writeframes(b'\x00\x00'*16000); w.close()"` (create the `fixtures` folder first).
- [ ] **Step 2:** Write the failing tests (see Tests) and see them fail.
- [ ] **Step 3:** Implement `TranscriptResult`, `AudioDecodeError`, `MockTranscriber`, `get_transcriber`.
- [ ] **Step 4:** Implement `FasterWhisperTranscriber` (lazy import of `faster_whisper` inside the method so CI without model packages still imports `stt.py`).
- [ ] **Step 5:** Install model packages locally: `pip install -r requirements-models.txt`. Run the slow test: `RUN_SLOW=1 python -m pytest -q tests/test_stt_slow.py` (downloads Whisper `tiny` about 75 MB; see TECH-NOTES).
- [ ] **Step 6:** Record a 4-second Turkish sentence in the browser format your laptop produces (a `.webm` or `.m4a`), keep it local (`.gitignore` skips `.webm`, `.m4a`, `.mp3` outside `backend/eval/data/`), and prove the real transcriber decodes it by passing its bytes to `FasterWhisperTranscriber("tiny","cpu","int8").transcribe(...)` in a Python shell. Note in the PR which format you tested and what text came back. If decoding fails, the fix belongs here.

**Tests:** `tests/test_stt.py` (fast, no models):
- `test_mock_transcriber_returns_text`: `MockTranscriber().transcribe(b"abc", "audio/webm", "tr").text == "mock transcript"`.
- `test_mock_transcriber_silence_returns_empty_text`: audio `b"silence"` gives `text == ""`.
- `test_mock_transcriber_empty_audio_raises`: `pytest.raises(AudioDecodeError)` for `b""`.
- `test_get_transcriber_mock_when_mock_models`: with `MOCK_MODELS=1` (the default in tests), `isinstance(get_transcriber(get_settings()), MockTranscriber)`.
- `test_get_transcriber_real_when_configured`: with `MOCK_MODELS=0` and `WHISPER_BACKEND=faster-whisper`, the result is a `FasterWhisperTranscriber` and no model is loaded yet (construction is cheap).

`tests/test_stt_slow.py` (marked `@pytest.mark.slow`; the skip rule for it lives in `conftest.py` from T-02):
- `test_real_whisper_silence_returns_empty`: `FasterWhisperTranscriber("tiny","cpu","int8").transcribe(<silence.wav bytes>, "audio/wav", "en").text == ""`.

**Verify:** `cd backend && python -m pytest -q tests/test_stt.py && RUN_SLOW=1 python -m pytest -q tests/test_stt_slow.py`
Expected: `5 passed`, then `1 passed`.

**Definition of done:**
- [ ] Verify command passes; full `python -m pytest -q` and `ruff check .` pass without model packages installed in a clean venv.
- [ ] PR description names the browser audio format you decoded successfully.
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** importing `faster_whisper` at the top of the file (breaks CI); forgetting that `segments` is a generator and the transcription only runs when you iterate it (wrap in `list(...)`); loading the model on every call instead of once; running Whisper in the async event loop (T-10 handles threads).

### T-06: Translator interface, mock, NLLB

**Goal:** translate a sentence between two enabled languages through one interface, with a mock for tests and the real NLLB-200 600M model.

**Depends on:** T-02. **Workstream:** B.

**Files:**
- Create: `backend/app/translate.py`, `backend/tests/test_translate.py`, `backend/tests/test_translate_slow.py`

**Interfaces:**
- Produces in `app/translate.py`:
  - `class Translator(Protocol): def translate(self, text: str, source: str, target: str) -> str` (`source`, `target` are two-letter codes such as `"tr"`).
  - `class MockTranslator`: returns `f"[{target}] {text}"`; if `source == target` returns `text` unchanged.
  - `class NllbTranslator(model_name: str, device: str)`: lazy-loads `AutoTokenizer` and `AutoModelForSeq2SeqLM`; maps codes with `languages.get_language(code).nllb`; calls `tokenizer(text, return_tensors="pt")` with `tokenizer.src_lang` set to the source NLLB code, then `model.generate(**inputs, forced_bos_token_id=tokenizer.convert_tokens_to_ids(target_nllb), max_length=256)` and decodes with `batch_decode(..., skip_special_tokens=True)[0]`. Returns `text` unchanged when `source == target` or when `text.strip() == ""`.
  - `get_translator(settings: Settings) -> Translator`: mock if `settings.mock_models` or `settings.translator_backend == "mock"`, else `NllbTranslator(settings.nllb_model, settings.nllb_device)`.
- Consumed later by: `pipeline.process_utterance` (T-10), BLEU script (T-27).

- [ ] **Step 1:** Write the failing tests (see Tests).
- [ ] **Step 2:** Implement `MockTranslator` and `get_translator`.
- [ ] **Step 3:** Implement `NllbTranslator` with lazy imports of `transformers` and `torch` inside a `_load()` method called once.
- [ ] **Step 4:** Run the slow test locally (first run downloads about 2.5 GB, see TECH-NOTES; check `df -h` has 10 GB free first).
- [ ] **Step 5:** Try five Turkish and five English sentences by hand in a Python shell and paste the outputs into the PR description.

**Tests:** `tests/test_translate.py` (fast):
- `test_mock_translator_prefixes_target`: `MockTranslator().translate("hi","en","tr") == "[tr] hi"`.
- `test_mock_translator_same_language_unchanged`: `translate("hi","en","en") == "hi"`.
- `test_get_translator_mock_in_tests`: `isinstance(get_translator(get_settings()), MockTranslator)`.
- `test_nllb_codes_are_mapped`: `languages.get_language("tr").nllb == "tur_Latn"` (guards the table this task relies on).

`tests/test_translate_slow.py` (`@pytest.mark.slow`):
- `test_real_nllb_english_to_turkish`: `NllbTranslator("facebook/nllb-200-distilled-600M","cpu").translate("Good morning, how are you?","en","tr")` is a non-empty string different from the input.
- `test_real_nllb_turkish_to_english`: `translate("Toplantıyı başlatalım.","tr","en")` contains the word `meeting` (case-insensitive).

**Verify:** `cd backend && python -m pytest -q tests/test_translate.py && RUN_SLOW=1 python -m pytest -q tests/test_translate_slow.py`
Expected: `4 passed`, then `2 passed`.

**Definition of done:**
- [ ] Verify command passes; full test run and `ruff check .` pass in a clean venv without model packages.
- [ ] PR description lists the ten hand-tried sentences with outputs.
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** setting `src_lang` after tokenizing (set it before); using the wrong `forced_bos_token_id` (it must be the target language token); importing `torch` at module top; forgetting `model.eval()` is not needed for `generate` but `torch.no_grad()` saves memory; downloading on CI.

### T-07: Protocol message models

**Goal:** typed models and a parser for every WebSocket message in DESIGN.md section 6.

**Depends on:** T-02. **Workstream:** C.

**Files:**
- Create: `backend/app/protocol.py`, `backend/tests/test_protocol.py`

**Interfaces:**
- Produces in `app/protocol.py` (pydantic `BaseModel`s, field names exactly as DESIGN.md):
  - `class ErrorCode(StrEnum)` with one member per code in the DESIGN.md error table (`bad_message`, `not_joined`, `invalid_room_id`, `invalid_name`, `name_taken`, `unsupported_language`, `room_full`, `audio_too_large`, `audio_empty`, `no_speech`, `stt_failed`, `translation_failed`, `meeting_ended`, `summary_failed`); member names upper-case (`ErrorCode.NAME_TAKEN`), values lower-case strings.
  - `class ProtocolError(Exception)`: `__init__(self, code: ErrorCode, message: str)`.
  - Client messages: `JoinMessage(type: Literal["join"], room_id: str, name: str, language: str, tts: bool = False)`, `UtteranceMessage(type: Literal["utterance"], utterance_id: str, mime_type: str, audio_b64: str, duration_ms: int)`, `EndMeetingMessage(type: Literal["end_meeting"])`, `LeaveMessage(type: Literal["leave"])`.
  - Server messages: `ParticipantInfo(participant_id, name, language)`, `JoinedMessage`, `ParticipantsMessage`, `TranscriptMessage`, `Timings(stt: int, translate: int, total: int)`, `TranslationMessage`, `TtsAudioMessage`, `SummaryMessage`, `MeetingEndedMessage`, `ErrorMessage` with the fields and `type` literals listed in DESIGN.md section 6.
  - `parse_client_message(raw: str) -> JoinMessage | UtteranceMessage | EndMeetingMessage | LeaveMessage`: parses JSON text; raises `ProtocolError(ErrorCode.BAD_MESSAGE, ...)` for invalid JSON, a non-object, an unknown `type` or failed validation.
  - `validate_join(msg: JoinMessage) -> None`: raises `ProtocolError(INVALID_ROOM_ID)` unless `room_id` matches `^[A-Za-z0-9_-]{1,40}$`; `ProtocolError(INVALID_NAME)` unless `name.strip()` has 1 to 30 characters.
  - `to_json(message: BaseModel) -> dict`: `message.model_dump(mode="json")`.

- [ ] **Step 1:** Write the failing tests (see Tests).
- [ ] **Step 2:** Implement the models and `parse_client_message`.
- [ ] **Step 3:** Implement `validate_join` and `to_json`.
- [ ] **Step 4:** Compare each model's field names with DESIGN.md section 6, row by row.

**Tests:** `tests/test_protocol.py`:
- `test_parse_join_ok`: valid join JSON becomes `JoinMessage` with `tts is False`.
- `test_parse_utterance_ok`: valid utterance JSON keeps `audio_b64` and `duration_ms`.
- `test_parse_invalid_json_raises_bad_message`: `parse_client_message("not json")` raises `ProtocolError` with `code == ErrorCode.BAD_MESSAGE`.
- `test_parse_unknown_type_raises_bad_message`.
- `test_parse_missing_field_raises_bad_message`: a `join` without `name`.
- `test_validate_join_rejects_bad_room_id`: `"has space"` gives `INVALID_ROOM_ID`.
- `test_validate_join_rejects_empty_name`: `"   "` gives `INVALID_NAME`.
- `test_translation_message_serializes_to_design_shape`: the dict from `to_json(TranslationMessage(...))` has exactly the keys `type, utterance_id, speaker_id, speaker_name, source_language, target_language, source_text, text, translated, ts, timings_ms`.
- `test_error_code_values_are_lowercase_strings`: `ErrorCode.NAME_TAKEN == "name_taken"`.

**Verify:** `cd backend && python -m pytest -q tests/test_protocol.py`
Expected: `9 passed`.

**Definition of done:**
- [ ] Verify command passes; `ruff check .` passes.
- [ ] Every message type and field in DESIGN.md section 6 has a model (checked in step 4).
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** naming the timings field `timings` instead of `timings_ms` in `TranslationMessage`; forgetting `Literal` types so unknown `type` values slip through; validating language support here (that needs `Settings`, so it happens in T-09).

### T-08: In-memory rooms and RoomManager

**Goal:** a plain Python model of rooms, participants and transcript entries with no networking.

**Depends on:** T-07. **Workstream:** C.

**Files:**
- Create: `backend/app/rooms.py`, `backend/tests/test_rooms.py`

**Interfaces:**
- Produces in `app/rooms.py`:
  - `Send = Callable[[dict], Awaitable[None]]`
  - `@dataclass class Participant: participant_id: str; name: str; language: str; tts: bool; send: Send`
  - `@dataclass class TranscriptEntry: utterance_id: str; speaker_id: str; speaker_name: str; source_language: str; source_text: str; translations: dict[str, str]; ts: float`
  - `class RoomError(Exception)`: `__init__(self, code: ErrorCode, message: str)` (reuse `protocol.ErrorCode`).
  - `class Room`: attributes `room_id: str`, `participants: dict[str, Participant]`, `entries: list[TranscriptEntry]`, `ended: bool`, `last_activity: float`; methods `add_participant(name: str, language: str, tts: bool, send: Send, max_participants: int) -> Participant` (assigns ids `p_1`, `p_2`, ... never reused in this room; raises `RoomError(NAME_TAKEN)` when another participant has the same name compared case-insensitively after strip; raises `RoomError(ROOM_FULL)` when the limit is reached); `remove_participant(participant_id: str) -> None` (unknown id is ignored); `participant_infos() -> list[ParticipantInfo]`; `target_languages(exclude_id: str) -> set[str]` (languages of everyone except `exclude_id`); `async broadcast(message: dict, exclude: set[str] | None = None) -> None` (sends to every participant not excluded; one failing `send` must not stop the others; failures are swallowed and that participant is removed); `touch() -> None` (updates `last_activity` to `time.time()`).
  - `class RoomManager`: `get_or_create(room_id: str) -> Room`, `get(room_id: str) -> Room | None`, `delete_if_empty(room_id: str) -> None` (removes a room that is empty and not needed: see test), `cleanup_expired(now: float, ttl_minutes: int) -> int` (removes rooms with no participants that were idle longer than the TTL, returns how many), `__len__`.

- [ ] **Step 1:** Write the failing tests (see Tests).
- [ ] **Step 2:** Implement `Participant`, `TranscriptEntry`, `RoomError`, `Room`.
- [ ] **Step 3:** Implement `RoomManager`.
- [ ] **Step 4:** Run tests and lint.

**Tests:** `tests/test_rooms.py` (use `asyncio.run` for async methods; `send` is a list-appending fake coroutine):
- `test_add_participant_assigns_sequential_ids`: ids are `p_1`, `p_2`.
- `test_duplicate_name_rejected_case_insensitive`: adding "Doruk" then " doruk " raises `RoomError` with `code == ErrorCode.NAME_TAKEN`.
- `test_room_full_rejected`: with `max_participants=2`, third add raises `ROOM_FULL`.
- `test_remove_participant_frees_the_name`: after removal the same name can join again.
- `test_remove_unknown_participant_is_noop`.
- `test_target_languages_excludes_speaker`: speaker `tr`, others `en`, `en`, `de` gives `{"en","de"}`.
- `test_broadcast_skips_excluded`: excluded participant's fake `send` list stays empty.
- `test_broadcast_survives_failing_send`: one `send` raises `RuntimeError`; others still receive; the failing participant is removed.
- `test_manager_get_or_create_returns_same_room`.
- `test_cleanup_expired_removes_idle_rooms`: room with `last_activity = 0`, `cleanup_expired(now=10_000, ttl_minutes=1)` returns 1 and `len(manager) == 0`.
- `test_delete_if_empty_keeps_room_with_entries`: an empty room that has transcript entries stays (the transcript download needs it until it expires).

**Verify:** `cd backend && python -m pytest -q tests/test_rooms.py`
Expected: `11 passed`.

**Definition of done:**
- [ ] Verify command passes; `ruff check .` passes.
- [ ] `rooms.py` imports nothing from FastAPI (it is plain Python).
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** removing a participant while iterating over the dict (iterate over a copy); reusing participant ids; deleting rooms that still hold a transcript people want to download.

### T-09: WebSocket endpoint: join, leave, participants

**Goal:** `/ws` accepts `join`, announces participants, handles `leave` and disconnects, and reports errors with the codes in DESIGN.md. This task also wires CORS, the `/ws` route and the room cleanup.

**Depends on:** T-05, T-06, T-08. **Workstream:** C.

**Files:**
- Create: `backend/app/services.py`, `backend/tests/test_ws_join.py`
- Modify: `backend/app/main.py`

**Interfaces:**
- Produces in `app/services.py`: `@dataclass class Services: settings: Settings; rooms: RoomManager; transcriber: Transcriber; translator: Translator; synthesizer: Any | None = None` (`synthesizer` is filled in by T-24); `build_services(settings: Settings) -> Services` builds `RoomManager()`, `get_transcriber(settings)` and `get_translator(settings)` (constructing them is cheap: models load on first use).
- Modifies `create_app(settings: Settings | None = None, services: Services | None = None) -> FastAPI`: uses `get_settings()` and `build_services(settings)` for the missing arguments; stores `app.state.services`; adds CORS middleware with `settings.allowed_origins_list` (this is the only place CORS is set up; T-16 relies on it); adds `@app.websocket("/ws")`.
- WebSocket behavior:
  - accept; the first valid message must be `join`. A message that does not parse gets `error` `bad_message`; a valid message other than `join` gets `not_joined`. The socket stays open and keeps waiting; after 5 such bad attempts close it with code 1008.
  - on `join`: `validate_join`; `language` must be in `settings.supported_language_codes` else `unsupported_language`; then `services.rooms.cleanup_expired(time.time(), settings.room_ttl_minutes)` (this is the only place idle rooms are removed: no background task, every join does the check); then `room = rooms.get_or_create(room_id)`; if `room.ended` send `meeting_ended` (an ended room takes no new joins; use a new room name for a new meeting); then `room.add_participant(...)` and on `RoomError` send its code. A failed join calls `rooms.delete_if_empty(room_id)`.
  - on success: `room.touch()`, send `joined` to the new client, then `participants` to everyone with `room.broadcast`.
  - on `leave` or `WebSocketDisconnect`: remove the participant, `room.touch()`, broadcast `participants` to those who remain, call `rooms.delete_if_empty`.
  - after joining, `utterance` and `end_meeting` are accepted but ignored until T-10 and T-18 add handlers; a second `join` on the same socket gives `bad_message`.
- Helper: `async def send_json(websocket, message: dict) -> None` in `main.py` (used as the participant's `send`). Messages are built with the protocol models and `protocol.to_json`.

- [ ] **Step 1:** Write failing tests (see Tests) using `TestClient(create_app()).websocket_connect("/ws")`. Reach the rooms in tests through `app.state.services.rooms`.
- [ ] **Step 2:** Create `services.py` and call `build_services` inside `create_app`; add the CORS middleware.
- [ ] **Step 3:** Implement the `/ws` endpoint loop.
- [ ] **Step 4:** Run tests; then start the server and connect by hand with `python -m websockets ws://localhost:8000/ws` (the `websockets` package comes with `uvicorn[standard]`) and send a join message.

**Tests:** `tests/test_ws_join.py`:
- `test_join_receives_joined_and_participants`: send a valid join; first received is `type == "joined"` with `participant_id == "p_1"`; second is `participants` with one entry.
- `test_second_client_sees_both`: two connections to the same room; both end up with a `participants` message listing two names.
- `test_leave_broadcasts_updated_participants`: second client sends `leave`; first client receives `participants` with one entry.
- `test_disconnect_removes_participant`: closing the second socket produces the same update for the first.
- `test_duplicate_name_gets_name_taken_error`: second join with the same name receives `error` with `code == "name_taken"`.
- `test_unsupported_language_error`: `language: "xx"` gives `unsupported_language`.
- `test_message_before_join_gives_not_joined`: sending `{"type":"end_meeting"}` first gives `not_joined`.
- `test_garbage_gives_bad_message_and_connection_stays_open`: send `"not json"`, receive `bad_message`, then a valid join still works.
- `test_invalid_room_id_error`: `room_id: "bad room"` gives `invalid_room_id`.
- `test_join_ended_room_gets_meeting_ended_error`: after the first client joined `demo`, set `app.state.services.rooms.get("demo").ended = True`; a second join to `demo` receives `error` with `code == "meeting_ended"`.
- `test_join_removes_expired_idle_rooms`: before connecting, create `rooms.get_or_create("old")` and set its `last_activity = 0`; after a client joins `demo`, `rooms.get("old") is None`.

**Verify:** `cd backend && python -m pytest -q tests/test_ws_join.py`
Expected: `11 passed`.

**Definition of done:**
- [ ] Verify command passes; full test run and `ruff check .` pass.
- [ ] Manual check with `python -m websockets` shows `joined` and `participants`.
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** not catching `WebSocketDisconnect` (the server logs a traceback and never cleans up the participant); sending on a closed socket; forgetting CORS (browsers block the transcript download in T-16 without it; WebSockets themselves do not need it); blocking the event loop.

### T-10: Utterance pipeline wired to the WebSocket

**Goal:** an `utterance` message becomes `transcript` for the speaker and `translation` for everyone else, using the transcriber and translator.

**Depends on:** T-05, T-06, T-09. **Workstream:** C.

**Files:**
- Create: `backend/app/pipeline.py`, `backend/tests/test_pipeline.py`, `backend/tests/test_ws_utterance.py`
- Modify: `backend/app/main.py` (handle `utterance`), `backend/app/stt.py` (narrow the error wrapping, see below), `backend/tests/test_stt.py`

**Interfaces:**
- Produces in `app/pipeline.py`:
  - `async def process_utterance(room: Room, speaker: Participant, msg: UtteranceMessage, services: Services) -> None`
  - Behavior in order: reject when `room.ended` with `meeting_ended`; decode `msg.audio_b64` (invalid base64 or empty gives `error` `audio_empty` to the speaker); reject decoded size above `settings.max_audio_bytes` with `audio_too_large`; reject `msg.duration_ms > settings.max_utterance_seconds * 1000` with `audio_too_large`; run `services.transcriber.transcribe(...)` via `asyncio.to_thread` inside `async with model_semaphore` (module-level helper `get_model_semaphore(size: int) -> asyncio.Semaphore` creating one semaphore per event loop and size); `AudioDecodeError` gives `audio_empty`, other exceptions give `stt_failed`; empty text gives `no_speech`; send `transcript` to the speaker; for each distinct target language from `room.target_languages(speaker.participant_id)` that differs from the speaker's, translate once (thread plus semaphore); a failure gives `translation_failed` to the speaker and the pipeline stops; send one `translation` message per other participant (same-language peers get `translated: false` and the source text); fill `timings_ms`; append `TranscriptEntry` to `room.entries` with every translation produced plus the source text under `source_language`; call `room.touch()`.
  - Every `error` message sets `utterance_id` to `msg.utterance_id`. The speaker may have left while the models ran: send to the speaker through a small helper that swallows send errors, and send to the others with `room.broadcast`-style isolation (one failing `send` never stops the rest).
  - Models are not thread-safe: `NllbTranslator` shares one tokenizer (`src_lang` is set per call) and both model classes load lazily without a lock. They are safe only because the semaphore keeps `MODEL_CONCURRENCY` at 1. Write this as a comment above `get_model_semaphore`; never raise the setting above 1.
- Modifies `stt.py`: in `FasterWhisperTranscriber.transcribe` only the `model.transcribe(...)` call (it decodes the audio when it starts) is wrapped in `AudioDecodeError`; errors raised while iterating `segments` (a model crash) now propagate unchanged, so the pipeline reports them as `stt_failed` (T-05 wrapped everything, which made `stt_failed` unreachable for the real model).
- WebSocket: in the `/ws` loop, an `utterance` message from a joined client starts `process_utterance` as an `asyncio.create_task` so the socket keeps reading; keep a reference to the task so exceptions are logged, not lost.

- [ ] **Step 1:** Write the failing pipeline tests with fake participants (list-appending `send`) and `Services` built with `MockTranscriber`/`MockTranslator`; run `process_utterance` with `asyncio.run`.
- [ ] **Step 2:** Implement `process_utterance`.
- [ ] **Step 3:** Narrow the error wrapping in `stt.py` and add its two tests; wire the WebSocket handler (`build_services` already builds the transcriber and translator since T-09).
- [ ] **Step 4:** Write the WebSocket tests with `TestClient` and two sockets.
- [ ] **Step 5:** Run everything; then run the real models once by hand with `MOCK_MODELS=0` and a short recorded sentence, using `python -m websockets` or the frontend after T-15. Also call `FasterWhisperTranscriber("tiny","cpu","int8").transcribe(b"not audio", "audio/webm", "en")` in a Python shell: it must raise `AudioDecodeError`. If it only fails while the segments are iterated, keep the old catch-all in `stt.py`, say so in the PR, and accept that `stt_failed` then only comes from other transcribers.

**Tests:** `tests/test_pipeline.py`:
- `test_speaker_gets_transcript_and_other_gets_translation`: speaker `tr`, other `en`; speaker's list has one `transcript` with `text == "mock transcript"`; other's list has one `translation` with `text == "[en] mock transcript"`, `translated is True`, `source_language == "tr"`, `target_language == "en"`.
- `test_same_language_peer_gets_source_text_untranslated`: peer with `tr` gets `translated is False` and `text == "mock transcript"`.
- `test_translator_called_once_per_distinct_language`: three listeners (`en`, `en`, `de`); a counting translator is called exactly twice.
- `test_silence_sends_no_speech_error_to_speaker_only`: audio `b"silence"` (as base64) gives one `error` `no_speech` to the speaker and nothing to the other.
- `test_empty_audio_sends_audio_empty_error`.
- `test_oversized_audio_sends_audio_too_large`: `max_audio_bytes` set to 10 with 20 bytes.
- `test_ended_room_rejects_utterance`: `room.ended = True` gives `meeting_ended`.
- `test_stt_exception_sends_stt_failed`: a transcriber that raises `RuntimeError`.
- `test_translation_exception_sends_translation_failed`.
- `test_disconnected_participant_does_not_break_others`: one listener's `send` raises; the other still gets its translation.
- `test_entry_saved_with_all_translations`: `room.entries[0].translations == {"tr": "mock transcript", "en": "[en] mock transcript"}`.
- `test_timings_present`: `timings_ms` has integer `stt`, `translate`, `total`.

`tests/test_stt.py` (two new fast tests that set `transcriber._model` to a fake object):
- `test_faster_whisper_decode_error_becomes_audio_decode_error`: the fake `transcribe` raises `ValueError`; `pytest.raises(AudioDecodeError)`.
- `test_faster_whisper_model_crash_is_not_a_decode_error`: the fake `transcribe` returns an iterator that raises `RuntimeError` and an `info` object; `pytest.raises(RuntimeError)`.

`tests/test_ws_utterance.py`:
- `test_end_to_end_two_clients`: two sockets join (`tr`, `en`); the first sends an `utterance` with base64 of `b"hello"`; first receives `transcript`, second receives `translation` with `text == "[en] mock transcript"`.

**Verify:** `cd backend && python -m pytest -q tests/test_stt.py tests/test_pipeline.py tests/test_ws_utterance.py`
Expected: `20 passed` (7 + 12 + 1).

**Definition of done:**
- [ ] Verify command passes; full test run and `ruff check .` pass.
- [ ] The manual real-model run produced a real transcript and translation (paste both in the PR).
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** calling the Whisper or NLLB function directly in `async def` (blocks every other participant); translating once per participant instead of once per language; sending the translation to the speaker; raising inside the background task so the user sees nothing (catch and send an `error`); raising `MODEL_CONCURRENCY` above 1 (the model classes are not thread-safe).

### T-11: Frontend protocol types and useRoomSocket

**Goal:** TypeScript types for every message and a React hook that owns the WebSocket and the room state.

**Depends on:** T-03, T-07. **Workstream:** D.

**Files:**
- Create: `frontend/lib/protocol.ts`, `frontend/lib/protocol.test.ts`, `frontend/lib/useRoomSocket.ts`, `frontend/lib/languages.ts`, `frontend/lib/session.ts`

**Interfaces:**
- Produces in `lib/protocol.ts`: types `ParticipantInfo`, `JoinedMessage`, `ParticipantsMessage`, `TranscriptMessage`, `TranslationMessage`, `TtsAudioMessage`, `SummaryMessage`, `MeetingEndedMessage`, `ErrorMessage`, union `ServerMessage`; functions `parseServerMessage(raw: string): ServerMessage | null` (null for invalid JSON or unknown `type`), `buildJoinMessage(roomId: string, name: string, language: string, tts: boolean): string`, `buildUtteranceMessage(utteranceId: string, mimeType: string, audioB64: string, durationMs: number): string`, `buildEndMeetingMessage(): string`, `buildLeaveMessage(): string`. Field names are the same as DESIGN.md section 6.
- Produces in `lib/languages.ts`: `export const LANGUAGES: {code: string; label: string}[]` with `tr` "Türkçe" and `en` "English".
- Produces in `lib/session.ts`: `type JoinInfo = {roomId: string; name: string; language: string; tts: boolean}`; `saveJoinInfo(info: JoinInfo): void` and `loadJoinInfo(): JoinInfo | null` using `sessionStorage` key `meeting-join-info`.
- Produces in `lib/useRoomSocket.ts`: `type SubtitleLine = {id: string; speakerName: string; text: string; ts: number; own: boolean}`; `type SocketStatus = "connecting" | "open" | "closed"`; `useRoomSocket(info: JoinInfo | null): { status: SocketStatus; participants: ParticipantInfo[]; lines: SubtitleLine[]; summary: SummaryMessage | null; ended: boolean; error: ErrorMessage | null; ttsQueue: TtsAudioMessage[]; sendUtterance(audioB64: string, mimeType: string, durationMs: number): string; endMeeting(): void; leave(): void; reconnect(): void; clearError(): void }`. `sendUtterance` returns the generated `utterance_id` (`crypto.randomUUID()`). On open it sends `join` once. `transcript` messages become lines with `own: true`; `translation` messages become lines with `own: false`.

- [ ] **Step 1:** Write failing tests for `protocol.ts` (see Tests), then implement it.
- [ ] **Step 2:** Implement `languages.ts` and `session.ts`.
- [ ] **Step 3:** Implement `useRoomSocket.ts` with `useEffect` opening `new WebSocket(BACKEND_WS_URL)`; close it on unmount. Keep message handling in one reducer-style function so it is easy to read.
- [ ] **Step 4:** Run lint, tests, build.

**Tests:** `lib/protocol.test.ts`:
- `parseServerMessage returns null for invalid json`.
- `parseServerMessage returns null for unknown type`.
- `parseServerMessage parses a translation message with timings_ms`: the result has `type === "translation"` and `timings_ms.total` is a number.
- `buildJoinMessage produces the design shape`: `JSON.parse(buildJoinMessage("demo","Serenay","tr",false))` equals `{type:"join", room_id:"demo", name:"Serenay", language:"tr", tts:false}`.
- `buildUtteranceMessage produces the design shape`: keys `type, utterance_id, mime_type, audio_b64, duration_ms`.

**Verify:** `cd frontend && npm run lint && npm test && npm run build`
Expected: lint clean, `5 passed` (plus T-03 tests), build succeeds.

**Definition of done:**
- [ ] Verify command passes.
- [ ] Types match DESIGN.md section 6 field by field (checked against the table).
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** camelCase field names in the JSON (the wire format is snake_case); sending `join` before the socket is open; opening two sockets because React StrictMode runs effects twice in development (guard with a ref or close in cleanup); putting the hook in a Server Component (it needs `"use client"`).

### T-12: Frontend join screen

**Goal:** the screen at `/` where a user enters room, name and language and navigates to the room.

**Depends on:** T-11. **Workstream:** D.

**Files:**
- Create: `frontend/components/JoinForm.tsx`, `frontend/lib/joinValidation.ts`, `frontend/lib/joinValidation.test.ts`
- Modify: `frontend/app/page.tsx`

**Interfaces:**
- Produces in `lib/joinValidation.ts`: `validateJoinInput(roomId: string, name: string): {roomId?: string; name?: string}` returning an error message per invalid field (room id must match `^[A-Za-z0-9_-]{1,40}$`; name trimmed 1 to 30 chars); an empty object means valid.
- Produces: `JoinForm` client component: inputs Room, Name, Language (`LANGUAGES` from T-11), checkbox "Read translations aloud" (hidden until T-25 sets a constant `TTS_ENABLED = true` in `lib/config.ts`; default `false`), submit button "Join room". On submit it calls `saveJoinInfo` and `router.push("/room/" + roomId)`.
- Consumes: `LANGUAGES`, `saveJoinInfo` (T-11).

- [ ] **Step 1:** Write failing tests for `validateJoinInput`.
- [ ] **Step 2:** Implement it.
- [ ] **Step 3:** Build `JoinForm` following the join screen wireframe in DESIGN.md section 12; dark theme, labels tied to inputs, visible focus ring, 44 px minimum touch height.
- [ ] **Step 4:** Use it in `app/page.tsx`. Show the browser-cannot-record warning when `typeof MediaRecorder === "undefined"`.
- [ ] **Step 5:** Run `npm run dev` and check at 390 px width and at desktop width.

**Tests:** `lib/joinValidation.test.ts`:
- `accepts a valid room and name`.
- `rejects a room id with spaces`.
- `rejects an empty name after trim`.
- `rejects a name longer than 30 characters`.

**Verify:** `cd frontend && npm run lint && npm test && npm run build`
Expected: all pass (`4` new tests). Manual: join form at `http://localhost:3000` submits and navigates to `/room/demo` (page can be a stub until T-14).

**Definition of done:**
- [ ] Verify command passes.
- [ ] Screenshot (390 px and desktop) attached to the PR.
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** white inputs on the dark page (set input background and text colours explicitly); no `htmlFor` on labels; storing the join info in the URL (names with special characters break routes; use `sessionStorage` as in T-11).

### T-13: Frontend push-to-talk recorder

**Goal:** a hook and a button that record one utterance per press-and-hold and return it as one blob.

**Depends on:** T-03. **Workstream:** A (audio) or D.

**Files:**
- Create: `frontend/lib/audio.ts`, `frontend/lib/audio.test.ts`, `frontend/lib/useRecorder.ts`, `frontend/components/PushToTalkButton.tsx`

**Interfaces:**
- Produces in `lib/audio.ts`: `MIME_CANDIDATES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"] as const`; `pickMimeType(isSupported?: (t: string) => boolean): string | null` (default checks `MediaRecorder.isTypeSupported`; returns the first supported candidate or `null`); `blobToBase64(blob: Blob): Promise<string>` (returns only the base64 payload, without the `data:` prefix); `MAX_RECORD_SECONDS = 30`.
- Produces in `lib/useRecorder.ts`: `type RecordedAudio = {blob: Blob; mimeType: string; durationMs: number}`; `type RecorderState = "idle" | "recording" | "unsupported" | "denied"`; `useRecorder(): {state: RecorderState; start(): Promise<void>; stop(): Promise<RecordedAudio | null>}`. `start` requests `getUserMedia({audio: true})` (only works on `https` or `localhost`), creates a `MediaRecorder` with `{mimeType}` from `pickMimeType`, collects `dataavailable` chunks, and auto-stops after `MAX_RECORD_SECONDS`. `stop` resolves with the blob once the recorder fires `stop`, releases the microphone tracks, and returns `null` when the press lasted under 300 ms. A denied permission sets state `denied`.
- Produces: `PushToTalkButton` component props `{onRecorded: (audio: RecordedAudio) => void; disabled?: boolean}`; uses pointer events (`onPointerDown`, `onPointerUp`, `onPointerLeave`, `onPointerCancel`) so touch and mouse both work; also Space key hold when focused.

- [ ] **Step 1:** Write failing tests for `pickMimeType` (see Tests), then implement `audio.ts`.
- [ ] **Step 2:** Implement `useRecorder.ts` and `PushToTalkButton.tsx`.
- [ ] **Step 3:** Make a throwaway page or use the room stub to record a clip, log the blob size and MIME type to the console, and play it back with `new Audio(URL.createObjectURL(blob))`.
- [ ] **Step 4:** Test in Chrome and, if available, Safari. Write the MIME type each one produced in the PR description.

**Tests:** `lib/audio.test.ts`:
- `pickMimeType prefers webm opus when supported`: supporting everything returns `"audio/webm;codecs=opus"`.
- `pickMimeType falls back to mp4 when webm is not supported`: only `audio/mp4` supported returns `"audio/mp4"`.
- `pickMimeType returns null when nothing is supported`.
- `blobToBase64 returns payload without data prefix`: `await blobToBase64(new Blob(["hi"]))` equals `"aGk="`.

**Verify:** `cd frontend && npm run lint && npm test && npm run build`
Expected: all pass (`4` new tests). Manual: hold the button, speak, release, hear the clip play back.

**Definition of done:**
- [ ] Verify command passes.
- [ ] PR names the MIME type produced in each browser tried.
- [ ] Microphone indicator turns off after release (tracks stopped).
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** forgetting to stop the stream tracks (the browser keeps the mic on); using `mousedown` only (touch screens never fire it reliably, use pointer events); treating `getUserMedia` as available on plain `http` over a LAN address (it only works on `https` or `localhost`); reading `dataavailable` before the `stop` event has fired.

### T-14: Frontend room screen with live subtitles

**Goal:** the room page connects to the backend, shows participants and subtitles, and sends the push-to-talk recording.

**Depends on:** T-11, T-12, T-13. **Workstream:** D.

**Files:**
- Create: `frontend/app/room/[roomId]/page.tsx` (a thin wrapper), `frontend/components/RoomClient.tsx` (reads the join info, picks live or demo room), `frontend/components/RoomScreen.tsx` (the room layout), `frontend/components/SubtitleList.tsx`, `frontend/components/ParticipantList.tsx`, `frontend/components/ErrorBanner.tsx`; demo mode: `frontend/lib/demo.ts`, `frontend/lib/useDemoRoom.ts` (open `/room/demo?demo=1`, dev only, no backend needed; it does not replace the real check in T-15)

**Interfaces:**
- Consumes: `loadJoinInfo`, `useRoomSocket`, `PushToTalkButton`, `blobToBase64` (T-11, T-13).
- Produces: `SubtitleList` props `{lines: SubtitleLine[]}` (auto-scroll to newest, speaker name and time on top, text large; own lines are visually distinct); `ParticipantList` props `{participants: ParticipantInfo[]}` (name plus language code); `ErrorBanner` props `{error: ErrorMessage | null; status: SocketStatus; onDismiss: () => void; onReconnect: () => void}` (minimal version here; T-20 completes the friendly texts).
- Room page logic: if `loadJoinInfo()` is `null` or its `roomId` differs from the URL, redirect to `/`. When the recorder returns audio, call `blobToBase64`, then `sendUtterance(b64, mimeType, durationMs)`. Show the wireframe from DESIGN.md section 12.

- [ ] **Step 1:** Build `SubtitleList`, `ParticipantList`, `ErrorBanner`.
- [ ] **Step 2:** Build the room page wiring the hook, the button and the lists.
- [ ] **Step 3:** With the backend running in mock mode (`MOCK_MODELS=1`), open two browser windows, join the same room with different languages, hold the button in one and watch the mock subtitle appear in the other.
- [ ] **Step 4:** Check at 390 px and at desktop width; run lint, tests, build.

**Tests:** logic is thin and lives in earlier tasks; add one pure-function test file `frontend/lib/subtitles.test.ts` for a helper `formatTime(ts: number): string` (create `lib/subtitles.ts`) that returns `HH:MM:SS` in local time:
- `formatTime formats a unix timestamp as HH:MM:SS`: for `ts = new Date(2026, 0, 1, 14, 2, 11).getTime() / 1000` the result is `"14:02:11"`.
- `formatTime pads single digits`.

**Verify:** `cd frontend && npm run lint && npm test && npm run build`
Expected: all pass. Manual: two windows, mock subtitle `[en] mock transcript` shows in the English window after the Turkish window releases the button.

**Definition of done:**
- [ ] Verify command passes and the manual two-window check works (screenshot in the PR).
- [ ] Layout works at 390 px and desktop; subtitles are large and readable; dark theme; no green.
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** reading `sessionStorage` during server rendering (it exists only in the browser; read it inside `useEffect`); rendering the list without keys; letting the list grow forever without scrolling; blocking the UI while base64-encoding (it is fast for 30 s clips, keep it async).

### T-15: MVP integration check

**Goal:** prove the whole Phase 1 pipeline works with real models, two browser windows and two languages.

**Depends on:** T-10, T-14. **Workstream:** All (one person claims it, others join as testers).

**Files:**
- Create: `docs/MVP-CHECK.md` (results of the check: date, machine, models, sentences tried, observed latency, problems found)
- Modify: any file to fix bugs found, each fix in its own commit with a line in `MVP-CHECK.md`

**Interfaces:** none new.

- [ ] **Step 1:** Copy `.env.example` to `backend/.env` (leave keys empty); set `MOCK_MODELS=0`. Check disk space: `df -h` (first run downloads Whisper `small` about 0.5 GB and NLLB about 2.5 GB; see TECH-NOTES).
- [ ] **Step 2:** `cd backend && pip install -r requirements-models.txt` then `uvicorn app.main:app --port 8000`. Watch the log: the first utterance loads the models and is slow; the second is the realistic one.
- [ ] **Step 3:** `cd frontend && npm run dev`. Do not use demo mode (`?demo=1`) here: it has no backend. Open `http://localhost:3000` in two windows on this one laptop (one normal and one private window, or two browsers, so each gets its own microphone permission; wear headphones). Join room `demo`: one as Turkish, one as English.
- [ ] **Step 4:** Say five Turkish sentences and five English sentences. Record in `docs/MVP-CHECK.md`: what you said, what Whisper heard (the `transcript`), what the other side saw, and the `timings_ms.total` of each.
- [ ] **Step 5:** Try one failure on purpose: stay silent for a press; deny the microphone permission once.
- [ ] **Step 6:** File each bug you find as a new row in the "Open items" section of this plan (or fix it now if it is small).

**Tests:** manual check; the evidence is `docs/MVP-CHECK.md`.

**Verify:** `grep -c "^| " docs/MVP-CHECK.md`
Expected: at least `12` (header and separator rows count, so ten sentence rows give 12).

**Definition of done:**
- [ ] `docs/MVP-CHECK.md` exists with ten sentences, their outputs and timings.
- [ ] Silence press shows the "Didn't catch that" message (or an open item exists if T-20 is not done yet).
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** judging speed on the first utterance (model loading); testing with one window only; the microphone being held by the other window (use headphones and keep one window muted); judging translation quality from very long, run-on sentences.

### T-33: Optional: demo on several devices over HTTPS

**Goal:** let a second laptop or a phone join the same room with a working microphone (Could; the default demo uses one laptop, see T-30).

**Depends on:** T-15. **Workstream:** All.

Why this is needed: browsers expose the microphone (`navigator.mediaDevices`) only on `https` or `localhost` (see TECH-NOTES). Another device cannot reach your `localhost`, so both the page and the WebSocket need a secure public address.

**Files:**
- Modify: `README.md` (add a short "Several devices" section)
- Create: `docs/MULTI-DEVICE.md` (the commands that worked, the date, the devices tried)

**Interfaces:** no new names. This task changes only the values of `NEXT_PUBLIC_BACKEND_WS_URL` and `NEXT_PUBLIC_BACKEND_HTTP_URL` (in `frontend/.env.local`) and `ALLOWED_ORIGINS` (in `backend/.env`) for the run.

- [ ] **Step 1:** Install the Cloudflare quick-tunnel tool `cloudflared` (<https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/>) and start two quick tunnels, one per service: `cloudflared tunnel --url http://localhost:3000` and `cloudflared tunnel --url http://localhost:8000`. Each prints a `https://....trycloudflare.com` address; anyone with the address can reach that service, so stop the tunnels after the test.
- [ ] **Step 2:** Set `NEXT_PUBLIC_BACKEND_WS_URL=wss://<backend-tunnel-host>/ws` and `NEXT_PUBLIC_BACKEND_HTTP_URL=https://<backend-tunnel-host>` in `frontend/.env.local`, and `ALLOWED_ORIGINS=https://<frontend-tunnel-host>` in `backend/.env`. Restart both servers.
- [ ] **Step 3:** Verify on the first real run that WebSocket traffic passes through the tunnel (the Cloudflare page above does not state it). If it does not, `npm run dev -- --experimental-https` in `frontend/` serves the page on `https://localhost:3000` with a self-signed certificate (documented at <https://nextjs.org/docs/app/api-reference/cli/next>); that alone gives other devices no trusted address, so keep the one-laptop demo if both fail.
- [ ] **Step 4:** Open the frontend tunnel address on a phone or second laptop, join room `demo`, press the button, and check that the other window shows the subtitle. Record the working commands in `docs/MULTI-DEVICE.md`.

**Tests:** manual; the evidence is `docs/MULTI-DEVICE.md`.

**Verify:** `grep -c "cloudflared" docs/MULTI-DEVICE.md`
Expected: at least `1`.

**Definition of done:**
- [ ] `docs/MULTI-DEVICE.md` lists the commands that worked, or states that they failed and why.
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** forgetting to restore the `localhost` values afterwards; leaving the tunnels running; an old tunnel address left in `ALLOWED_ORIGINS`.

## Phase 2: Meeting features

### T-16: Transcript store and download endpoint

**Goal:** render a room's transcript as text and serve it for download.

**Depends on:** T-10. **Workstream:** C.

**Files:**
- Create: `backend/app/transcript_export.py`, `backend/tests/test_transcript_export.py`, `backend/tests/test_transcript_endpoint.py`
- Modify: `backend/app/main.py` (route `GET /rooms/{room_id}/transcript`; read the room with `app.state.services.rooms.get(room_id)`)

**Interfaces:**
- Produces in `app/transcript_export.py`: `render_transcript_txt(entries: list[TranscriptEntry], language: str, tz: tzinfo | None = None) -> str`: one line per entry, `[HH:MM:SS] Speaker: text`, joined with `\n`, final newline; `text` is `entry.translations[language]` if present, else `entry.source_text`; time from `entry.ts` in `tz` (default local time); an empty list returns `""`.
- Produces route: `GET /rooms/{room_id}/transcript?lang=tr` returns the text with media type `text/plain; charset=utf-8` and header `Content-Disposition: attachment; filename="transcript-<room_id>-<lang>.txt"`. Unknown room gives `404` with JSON `{"detail": "room not found"}`. Missing or unsupported `lang` gives `400`. CORS from T-09 allows the frontend origin.

- [ ] **Step 1:** Write failing tests (see Tests).
- [ ] **Step 2:** Implement `render_transcript_txt`.
- [ ] **Step 3:** Add the route.
- [ ] **Step 4:** Run tests; open the URL in a browser after a short mock conversation to see the download.

**Tests:** `tests/test_transcript_export.py`:
- `test_render_uses_translation_for_requested_language`: entry with translations `{"tr": "merhaba", "en": "hello"}`, language `"en"` gives a line ending with `Serenay: hello`.
- `test_render_falls_back_to_source_text`: language `"de"` with no German translation uses `source_text`.
- `test_render_formats_time`: with `tz=timezone.utc` and `ts=3661.0` the line starts with `[01:01:01]`.
- `test_render_empty_returns_empty_string`.

`tests/test_transcript_endpoint.py`:
- `test_transcript_endpoint_returns_attachment`: after a mock utterance in a `TestClient`, the response is `200`, header contains `attachment; filename="transcript-demo-en.txt"` and the body contains `[en] mock transcript`.
- `test_transcript_unknown_room_is_404`.
- `test_transcript_unsupported_lang_is_400`: `lang=xx`.

**Verify:** `cd backend && python -m pytest -q tests/test_transcript_export.py tests/test_transcript_endpoint.py`
Expected: `7 passed`.

**Definition of done:**
- [ ] Verify command passes; full test run and `ruff check .` pass.
- [ ] Downloading from a browser after a real conversation gives a readable `.txt` file.
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** putting non-ASCII file names in the header (the file name only uses the room id and language code); forgetting the room still exists after everyone left (T-08 keeps rooms with entries); returning JSON instead of plain text.

### T-17: Frontend transcript download link

**Goal:** a link in the room header that downloads the transcript in the user's language. (The "End meeting" button already exists in `RoomScreen.tsx` from T-14, with a tap-again confirmation; leave it as it is.)

**Depends on:** T-14, T-16. **Workstream:** D.

**Files:**
- Create: `frontend/lib/transcriptUrl.ts`, `frontend/lib/transcriptUrl.test.ts`
- Modify: `frontend/components/RoomScreen.tsx`

**Interfaces:**
- Produces: `buildTranscriptUrl(baseUrl: string, roomId: string, language: string): string` returning `${baseUrl}/rooms/${encodeURIComponent(roomId)}/transcript?lang=${encodeURIComponent(language)}`.
- `RoomScreen`: a "Download transcript" link (`<a href={buildTranscriptUrl(BACKEND_HTTP_URL, roomId, language)} download>`) in the room header, visible at any time. `RoomScreen` needs the user's language: pass it as a new prop `language` from `RoomClient` (`info.language`; the demo room passes `"en"`).

- [ ] **Step 1:** Write the failing test, then implement `buildTranscriptUrl`.
- [ ] **Step 2:** Add the link and the `language` prop.
- [ ] **Step 3:** Run lint, tests, build; try a download in the browser after a short conversation.

**Tests:** `lib/transcriptUrl.test.ts`:
- `builds the transcript url`: `buildTranscriptUrl("http://localhost:8000","demo","tr") === "http://localhost:8000/rooms/demo/transcript?lang=tr"`.
- `encodes unusual characters`: a room id `"a b"` becomes `a%20b`.

**Verify:** `cd frontend && npm run lint && npm test && npm run build`
Expected: all pass (`2` new tests). Manual: click Download transcript, get a `.txt` file with the conversation.

**Definition of done:**
- [ ] Verify command passes; manual download works.
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** hard-coding `localhost:8000` (use `BACKEND_HTTP_URL`); the browser opening the text instead of downloading (the backend header and the `download` attribute handle this).

### T-18: Summary backend and end_meeting handling

**Goal:** `end_meeting` marks the room ended and sends each participant a `summary` in their language, from Gemini when a key exists and from a plain extractive method otherwise.

**Depends on:** T-16. **Workstream:** E.

**Files:**
- Create: `backend/app/summary.py`, `backend/tests/test_summary.py`, `backend/tests/test_ws_end_meeting.py`
- Modify: `backend/app/main.py` (handle `end_meeting`)

**Interfaces:**
- Produces in `app/summary.py`:
  - `@dataclass class SummaryResult: text: str; action_items: list[str]; backend: str` (`backend` is `"gemini"` or `"extractive"`)
  - `extractive_summary(lines: list[str], max_sentences: int = 3) -> str`: splits lines into sentences, scores each by the frequency of its words across the whole text (ignoring words of 3 letters or fewer), returns the top sentences in original order joined with a space; empty input returns `""`.
  - `extract_action_items(lines: list[str], language: str) -> list[str]`: returns sentences containing a keyword; English keywords `will`, `need to`, `should`, `let's`, `todo`, `by tomorrow`, `send`, `prepare`; Turkish keywords `yapal`, `gönder`, `hazırla`, `lazım`, `gerek`, `unutma`, `yarına kadar`; other languages use the English list; at most 5 items.
  - `build_prompt(lines: list[str], language_name: str) -> str`: asks for a short summary and a bullet list of action items in `language_name`, in the exact format `SUMMARY:\n<text>\nACTION ITEMS:\n- <item>`.
  - `parse_summary_text(text: str) -> tuple[str, list[str]]`: reads that format; if the format is missing, returns the whole text as summary and an empty list.
  - `_call_gemini(prompt: str, settings: Settings) -> str`: the only function that touches the network; uses `google.genai.Client(api_key=settings.gemini_api_key)` and `client.interactions.create(model=settings.gemini_model, input=prompt)` then `.output_text` (call shape from the Gemini quickstart; see TECH-NOTES). Add `google-genai` to `requirements.txt`.
  - `summarize_meeting(entries: list[TranscriptEntry], language: str, settings: Settings) -> SummaryResult`: builds the lines `"Speaker: text"` in `language` (as in T-16); with no entries returns `SummaryResult("No one spoke in this meeting.", [], "extractive")`; uses Gemini when `settings.summary_backend` is `gemini`, or is `auto` with a non-empty `gemini_api_key` and `mock_models` false; any exception from Gemini falls back to extractive; `summary_backend == "extractive"` never calls Gemini.
- WebSocket: on `end_meeting` from a joined participant: if `room.ended` already, ignore; set `room.ended = True`; broadcast `meeting_ended`; then for each distinct participant language compute the summary once in a worker thread and send a `summary` message to each participant with that language. If everything fails send `error` `summary_failed` to the requester.

- [ ] **Step 1:** Write failing tests (see Tests); mock `_call_gemini` with `monkeypatch`.
- [ ] **Step 2:** Implement the pure functions first (`extractive_summary`, `extract_action_items`, `build_prompt`, `parse_summary_text`).
- [ ] **Step 3:** Implement `_call_gemini` and `summarize_meeting`.
- [ ] **Step 4:** Handle `end_meeting` in the WebSocket loop.
- [ ] **Step 5:** Get a free Gemini key at Google AI Studio (see TECH-NOTES), put it in your local `backend/.env`, and run one real summary by hand. Note the free tier may use your content to improve Google products: use only test conversations.

**Tests:** `tests/test_summary.py`:
- `test_extractive_summary_returns_requested_sentence_count`.
- `test_extractive_summary_empty_input`: returns `""`.
- `test_extract_action_items_english`: `["Doruk will send the slides.", "The weather is nice."]` gives `["Doruk will send the slides."]`.
- `test_extract_action_items_turkish`: a sentence with `gönder` is found.
- `test_parse_summary_text_reads_format`: parses `"SUMMARY:\nA\nACTION ITEMS:\n- x\n- y"` into `("A", ["x","y"])`.
- `test_parse_summary_text_without_format_returns_whole_text`.
- `test_summarize_meeting_uses_gemini_when_key_present`: settings with `GEMINI_API_KEY=k`, `MOCK_MODELS=0`; patched `_call_gemini` returns the formatted text; result `backend == "gemini"`.
- `test_summarize_meeting_falls_back_when_gemini_raises`: patched to raise; result `backend == "extractive"`.
- `test_summarize_meeting_without_key_is_extractive`.
- `test_summarize_meeting_no_entries`.

`tests/test_ws_end_meeting.py`:
- `test_end_meeting_sends_meeting_ended_then_summary_to_everyone`: two clients (`tr`, `en`) after one utterance; both receive `meeting_ended`, then a `summary` with their own `language`.
- `test_utterance_after_end_gets_meeting_ended_error`.

**Verify:** `cd backend && python -m pytest -q tests/test_summary.py tests/test_ws_end_meeting.py`
Expected: `12 passed`.

**Definition of done:**
- [ ] Verify command passes; full test run and `ruff check .` pass.
- [ ] With no key, a real end of meeting still sends a summary (extractive); with a key, `backend` is `gemini` (checked by hand once).
- [ ] No key is committed (`git grep -i "AIza"` prints nothing).
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** crashing the whole meeting end when Gemini is slow or the key is wrong (always fall back); calling the network inside tests; summarizing in one language only; running the summary in the event loop.

### T-19: Frontend end-of-meeting screen with summary

**Goal:** after `meeting_ended` the room page shows the summary, action items and the download button.

**Depends on:** T-17, T-18. **Workstream:** D.

**Files:**
- Create: `frontend/components/MeetingEndedPanel.tsx`
- Modify: `frontend/components/RoomScreen.tsx` (replace the placeholder "Meeting ended" block that T-14 left)

**Interfaces:**
- Produces: `MeetingEndedPanel` props `{summary: SummaryMessage | null; transcriptUrl: string; onLeave: () => void}`. While `summary` is `null` it shows "Writing the summary...". When `summary.backend === "extractive"` it shows the label "Basic summary (no AI key)".
- `RoomScreen`: when `room.ended` is true, render `MeetingEndedPanel` instead of the controls (it already switches on `room.ended`); the transcript URL comes from `buildTranscriptUrl` (T-17); Leave calls `room.leave()` and navigates to `/`.

- [ ] **Step 1:** Build the panel following the end-of-meeting wireframe in DESIGN.md section 12.
- [ ] **Step 2:** Wire it into `RoomScreen`.
- [ ] **Step 3:** Run a mock meeting with two windows, press End meeting in one, and see the panel in both.
- [ ] **Step 4:** Run lint, tests, build.

**Tests:** logic is presentational; add `frontend/lib/summaryLabel.test.ts` for `summaryLabel(backend: "gemini" | "extractive"): string | null` (create `lib/summaryLabel.ts`):
- `returns the basic summary label for extractive`: `"Basic summary (no AI key)"`.
- `returns null for gemini`.

**Verify:** `cd frontend && npm run lint && npm test && npm run build`
Expected: all pass (`2` new tests). Manual: two windows end the meeting and show the summary.

**Definition of done:**
- [ ] Verify command passes; screenshot of the end screen (mobile and desktop) in the PR.
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** showing the controls after the meeting ended (the user can still press the button; hide it); forgetting that each participant gets the summary in their own language.

### T-20: Frontend error handling and reconnect

**Goal:** every error in DESIGN.md section 11 has a friendly message, and a dropped connection can be recovered.

**Depends on:** T-14. **Workstream:** D.

**Files:**
- Create: `frontend/lib/errorMessages.ts`, `frontend/lib/errorMessages.test.ts`
- Modify: `frontend/components/RoomClient.tsx`, `frontend/components/RoomScreen.tsx`, `frontend/components/ErrorBanner.tsx`, `frontend/lib/useRoomSocket.ts`, `frontend/components/PushToTalkButton.tsx`, `frontend/components/JoinForm.tsx`

**Interfaces:**
- Produces: `friendlyError(code: string): string` mapping every error `code` in DESIGN.md section 6 to one short English sentence (unknown codes give "Something went wrong."); `recorderMessage(state: RecorderState): string | null` returning the microphone-blocked sentence for `denied`, the cannot-record sentence for `unsupported`, else `null`.
- `useRoomSocket`: when the socket closes unexpectedly set `status: "closed"`; `reconnect()` opens a new socket and sends `join` again (same name, language, room).
- Join form shows `friendlyError` text for `name_taken`, `room_full`, `unsupported_language`, `invalid_room_id`, `invalid_name`, `meeting_ended` (a join to a room whose meeting ended) under the form. Flow: when `error.code` is one of those six join codes and no `joined` message has arrived yet (`room.selfId` is still `null`), `LiveRoom` in `RoomClient.tsx` calls `sessionStorage.setItem('meeting-join-error', code)` then `router.replace('/')`; `JoinForm` reads and removes the key on mount. Pure helper `isJoinErrorCode(code: string): boolean` in `errorMessages.ts`. (`ErrorBanner` already has a minimal "Can't reach the server" banner with a Reconnect button from T-14; this task replaces its texts.)

- [ ] **Step 1:** Write failing tests (see Tests), then implement both functions.
- [ ] **Step 2:** Use them in `ErrorBanner`, the button and the join form.
- [ ] **Step 3:** Implement reconnect in `useRoomSocket` and a Reconnect button in the banner.
- [ ] **Step 4:** Try by hand: stop the backend while in a room (banner appears), start it again, press Reconnect (back in the room); deny the microphone; join with a taken name.
- [ ] **Step 5:** Run lint, tests, build.

**Tests:** `lib/errorMessages.test.ts`:
- `friendlyError covers every protocol error code`: for each of the 14 codes in the list copied from DESIGN.md the result is a non-empty string different from the generic fallback.
- `friendlyError falls back for unknown codes`.
- `recorderMessage explains denied permission`: contains `"Microphone blocked"`.
- `isJoinErrorCode recognises the six join codes`: true for `name_taken`, `room_full`, `unsupported_language`, `invalid_room_id`, `invalid_name`, `meeting_ended`; false for `no_speech`.
- `recorderMessage returns null when idle`.

**Verify:** `cd frontend && npm run lint && npm test && npm run build`
Expected: all pass (`5` new tests).

**Definition of done:**
- [ ] Verify command passes; the four manual cases in step 4 behave as described.
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** reconnecting without re-sending `join` (the backend ignores everything before a join); an error toast that never disappears; reconnect loops that hammer the server (one attempt per click is enough); a reconnect right after a drop can get `name_taken` because the server has not noticed the old socket yet (wait a few seconds and press Reconnect again).

### T-21: Frontend visual polish

**Goal:** the app looks like a finished product: dark, modern, large readable subtitles, one accent colour that is not green.

**Depends on:** T-14. **Workstream:** D.

**Files:**
- Modify: `frontend/app/globals.css`, `frontend/app/layout.tsx`, `frontend/app/page.tsx`, `frontend/components/*.tsx` (styling only, no behavior change). The dark theme and violet/amber palette from T-03 and T-14 already exist; this task refines them, it does not start over.

**Interfaces:** none new. Use the `frontend-design` skill for direction and the `web-design-guidelines` skill for the accessibility review.

- [ ] **Step 1:** Pick a type pair (one display font, one text font through `next/font`) and a small colour palette in CSS variables: background, surface, text, muted text, accent (violet or amber), danger. Document the variables at the top of `globals.css`.
- [ ] **Step 2:** Style the subtitle list: speaker name small and muted, subtitle text at least 20 px on mobile and 28 px on desktop, high contrast, the newest line emphasized, own lines visually distinct.
- [ ] **Step 3:** Style the push-to-talk button: large circular target (at least 96 px), clear recording state (colour and pulse), disabled state.
- [ ] **Step 4:** Add the join screen hero text and a subtle background (gradient or soft glow); no plain white anywhere.
- [ ] **Step 5:** Run the `web-design-guidelines` review on the changed components and fix what it finds (focus rings, labels, contrast, touch size).
- [ ] **Step 6:** Take screenshots at 390 px and at 1440 px for all three screens and attach them to the PR.

**Tests:** no logic changes; the existing tests must stay green. Contrast check by hand: text on background has a ratio of at least 4.5:1 (use any online contrast checker or the browser DevTools colour picker).

**Verify:** `cd frontend && npm run lint && npm test && npm run build`
Expected: all pass, unchanged test count.

**Definition of done:**
- [ ] Verify command passes; screenshots for all three screens at two widths in the PR.
- [ ] No green accent, no white page, subtitles readable from a metre away on a laptop.
- [ ] `prefers-reduced-motion` respected for the pulse animation.
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** changing behavior while styling; text smaller than 16 px; relying on colour alone for the recording state (add a text label "Recording"); forgetting the `focus-visible` ring.

### T-22: Enable a third language (bonus)

**Goal:** one extra language (default candidate: German `de`) works end to end through the language list, with no code changes beyond configuration and one table row.

**Depends on:** T-10, T-12. **Workstream:** B.

**Files:**
- Modify: `frontend/lib/languages.ts`, `.env.example`, `backend/tests/test_languages.py`
- Create: `backend/tests/test_third_language.py`

**Interfaces:**
- Backend: add the language code to `SUPPORTED_LANGUAGES` (for example `tr,en,de`); `languages.LANGUAGES` already contains `de`, `fr`, `es` from T-02.
- Frontend: `lib/languages.ts` offers only `tr` and `en` today; add `{code: "de", label: "Deutsch"}` to `LANGUAGES` (`languageLabel` uses the same list).
- The team decides the language in the "Open items" section; this task starts only when that item is filled in.

- [ ] **Step 1:** Fill in the chosen language in "Open items" below (team decision) and note it in the PR.
- [ ] **Step 2:** Write the failing test (see Tests).
- [ ] **Step 3:** Update `frontend/lib/languages.ts` and the `SUPPORTED_LANGUAGES` default in `.env.example`.
- [ ] **Step 4:** Run the real models with three windows (`tr`, `en`, third language) and note the results in `docs/MVP-CHECK.md` under a new heading.

**Tests:** `backend/tests/test_third_language.py`:
- `test_three_languages_fan_out`: with `SUPPORTED_LANGUAGES=tr,en,de` and mock models, three clients join; one `tr` utterance gives `[en] mock transcript` to the English client and `[de] mock transcript` to the German client.
- `test_third_language_rejected_when_not_enabled`: with the default `tr,en`, joining as `de` gives `unsupported_language`.

**Verify:** `cd backend && python -m pytest -q tests/test_third_language.py && cd ../frontend && npm run lint && npm test`
Expected: `2 passed` then frontend lint and tests clean.

**Definition of done:**
- [ ] Verify command passes; three-window real-model check noted in `docs/MVP-CHECK.md`.
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** adding the language to the frontend but not to `SUPPORTED_LANGUAGES` (join is rejected); assuming `whisper` code equals `nllb` code (they differ; the table holds both).

## Phase 3: ElevenLabs text-to-speech

### T-23: Synthesizer interface, mock, ElevenLabs

**Goal:** turn translated text into MP3 audio bytes through one interface, with a mock for tests and a real ElevenLabs implementation using one fixed voice.

**Depends on:** T-02. **Workstream:** E.

**Files:**
- Create: `backend/app/tts.py`, `backend/tests/test_tts.py`
- Modify: `backend/requirements.txt` (add `elevenlabs`)

**Interfaces:**
- Produces in `app/tts.py`:
  - `class TtsError(Exception)`
  - `class Synthesizer(Protocol): def synthesize(self, text: str, language: str) -> bytes`
  - `class MockSynthesizer`: returns `b"MOCKMP3:" + text.encode()`.
  - `class ElevenLabsSynthesizer(api_key: str, voice_id: str, model_id: str)`: calls `ElevenLabs(api_key=api_key).text_to_speech.convert(voice_id=voice_id, text=text, model_id=model_id, output_format="mp3_44100_128")` (call shape from the ElevenLabs Python README; see TECH-NOTES) and joins the returned byte chunks; any exception becomes `TtsError`; empty text returns `b""` without a request.
  - `get_synthesizer(settings: Settings) -> Synthesizer | None`: `None` when `tts_backend == "off"`; `MockSynthesizer()` when `tts_backend == "mock"` or `mock_models` is true and `tts_backend != "off"`; `ElevenLabsSynthesizer(...)` when `tts_backend == "elevenlabs"` and `elevenlabs_api_key` is non-empty, else `None`.
- Consumed later by: `build_services` (T-24).

- [ ] **Step 1:** Write failing tests (see Tests); patch the ElevenLabs client with a fake.
- [ ] **Step 2:** Implement `MockSynthesizer`, `TtsError`, `get_synthesizer`.
- [ ] **Step 3:** Implement `ElevenLabsSynthesizer` (import `elevenlabs` inside `__init__` so imports stay cheap).
- [ ] **Step 4:** Create a free ElevenLabs account and API key (a browser step; the key goes only into your local `backend/.env` as `ELEVENLABS_API_KEY`). Free tier is 10,000 characters on the main models, about 10 minutes of speech, and voices from the shared Voice Library cannot be used through the API on the free plan (see TECH-NOTES). Whether the default voice id works on the free plan is unverified: if the first call is refused, pick a pre-made voice in the ElevenLabs dashboard, put its id in `ELEVENLABS_VOICE_ID` in your local `.env`, and tell the team (the default in `.env.example` and DESIGN.md changes in the same PR).
- [ ] **Step 5:** Run one real synthesis by hand and play the MP3. Count characters used and note them in the PR.

**Tests:** `tests/test_tts.py`:
- `test_mock_synthesizer_returns_bytes`.
- `test_get_synthesizer_off_returns_none`: default settings.
- `test_get_synthesizer_mock_backend`: `TTS_BACKEND=mock` gives `MockSynthesizer`.
- `test_get_synthesizer_elevenlabs_without_key_returns_none`.
- `test_elevenlabs_synthesizer_joins_chunks`: fake client returning `[b"a", b"b"]` gives `b"ab"` and receives `output_format == "mp3_44100_128"` and the configured `voice_id` and `model_id`.
- `test_elevenlabs_synthesizer_wraps_errors`: fake client raising `RuntimeError` gives `TtsError`.
- `test_empty_text_makes_no_request`.

**Verify:** `cd backend && python -m pytest -q tests/test_tts.py`
Expected: `7 passed`.

**Definition of done:**
- [ ] Verify command passes; full test run and `ruff check .` pass.
- [ ] A real MP3 was generated once and played (note in the PR; do not attach the key).
- [ ] `git grep -i "xi-api-key\|ELEVENLABS_API_KEY="` shows only `.env.example` and docs.
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** committing `.env`; testing against the real API in CI (wastes the 10,000 free characters); picking a Voice Library voice that is blocked on the free plan.

### T-24: TTS wiring: tts flag and tts_audio message

**Goal:** participants who joined with `tts: true` receive a `tts_audio` message for each translation addressed to them.

**Depends on:** T-10, T-23. **Workstream:** C or E.

**Files:**
- Modify: `backend/app/services.py` (`build_services` sets `synthesizer=get_synthesizer(settings)`), `backend/app/pipeline.py`
- Create: `backend/tests/test_pipeline_tts.py`

**Interfaces:**
- In `process_utterance`: after all `translation` messages are sent, for every recipient with `tts == True` whose message has `translated == True`, if `services.synthesizer` is not `None`, run `synthesize(text, language)` in a worker thread with `asyncio.to_thread` (it is a network call, so it does not need the model semaphore) and send `TtsAudioMessage(utterance_id, mime_type="audio/mpeg", audio_b64=<base64 of the bytes>)` to that recipient. On `TtsError` or any other exception, log it and send nothing: no `error` message is sent for TTS failures. The client shows "Read aloud unavailable" when no audio arrives within 10 s (T-25). Subtitles are never delayed by TTS: all `translation` messages go out first.

- [ ] **Step 1:** Write failing tests (see Tests) with `MockSynthesizer`.
- [ ] **Step 2:** Implement the TTS step in `process_utterance`.
- [ ] **Step 3:** Update `build_services`.
- [ ] **Step 4:** Run the tests; then do one real run with `TTS_BACKEND=elevenlabs` and your key.

**Tests:** `tests/test_pipeline_tts.py`:
- `test_tts_audio_sent_only_to_opted_in_participant`: two listeners, one with `tts=True`; only that one receives `tts_audio` with `mime_type == "audio/mpeg"` and `base64.b64decode(audio_b64) == b"MOCKMP3:[en] mock transcript"`.
- `test_no_tts_when_synthesizer_is_none`.
- `test_tts_failure_does_not_remove_subtitles`: a synthesizer that raises; the translation message was still delivered and no exception escapes.
- `test_translation_sent_before_tts_audio`: the order in the opted-in participant's list is `translation`, then `tts_audio`.
- `test_no_tts_for_untranslated_same_language_peer`: a `tts=True` peer with the speaker's language gets `translation` with `translated is False` and no `tts_audio`.

**Verify:** `cd backend && python -m pytest -q tests/test_pipeline_tts.py tests/test_pipeline.py`
Expected: `17 passed`.

**Definition of done:**
- [ ] Verify command passes; full test run and `ruff check .` pass.
- [ ] Real run: the opted-in participant gets `tts_audio` and the audio plays (checked with T-25 or by saving the decoded bytes to an `.mp3`).
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** synthesizing for every participant (burns the free characters); synthesizing the speaker's own words; blocking subtitles while waiting for ElevenLabs; synthesizing for same-language peers whose text was not translated (skip `translated is False`).

### T-25: Frontend read-aloud toggle and audio playback

**Goal:** the join form's "Read translations aloud" checkbox works, incoming `tts_audio` plays one clip at a time, and failures show a toast.

**Depends on:** T-14, T-24. **Workstream:** D.

**Files:**
- Create: `frontend/lib/audioQueue.ts`, `frontend/lib/audioQueue.test.ts`
- Modify: `frontend/lib/config.ts` (`TTS_ENABLED = true`), `frontend/components/RoomScreen.tsx`, `frontend/components/JoinForm.tsx` (`useRoomSocket` and `roomState.ts` already collect `tts_audio` into `ttsQueue`)

**Interfaces:**
- Produces: `class AudioQueue`: `constructor(play: (src: string) => Promise<void>)`; `enqueue(src: string): void` (plays in order, one at a time); `get length(): number` (clips waiting plus playing); `clear(): void`. The default `play` creates `new Audio(src)`, plays it and resolves on `ended`.
- Produces: `toDataUrl(msg: TtsAudioMessage): string` returning `data:${mime_type};base64,${audio_b64}`.
- `RoomScreen`: when `tts` was chosen at join, new items in `ttsQueue` go to the `AudioQueue` (`ttsQueue` only grows, so remember how many items were already handed over). If the user joined with `tts` and 10 seconds pass after a translation arrived without any `tts_audio`, show the toast "Read aloud unavailable". A "Mute" toggle clears the queue.

- [ ] **Step 1:** Write failing tests (see Tests), then implement `AudioQueue` and `toDataUrl`.
- [ ] **Step 2:** Wire the queue, the toggle and the toast.
- [ ] **Step 3:** Test by hand with `TTS_BACKEND=mock` (mock bytes are not playable audio: expect the toast path) and then with `TTS_BACKEND=elevenlabs` (audio plays). Autoplay rules need a user click first; the join button click counts.
- [ ] **Step 4:** Run lint, tests, build.

**Tests:** `lib/audioQueue.test.ts` (inject a fake `play` that resolves on demand):
- `plays clips in order, one at a time`: enqueue a, b, c; `play` is called with `a` only until it resolves, then `b`.
- `length counts waiting and playing clips`.
- `clear drops waiting clips`.
- `toDataUrl builds a data url`.

**Verify:** `cd frontend && npm run lint && npm test && npm run build`
Expected: all pass (`4` new tests). Manual: English listener hears the Turkish speaker's sentence read aloud.

**Definition of done:**
- [ ] Verify command passes; manual real-voice check done once (notes in the PR, no key attached).
- [ ] Mute works; subtitles still work with read-aloud off.
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** overlapping audio when two sentences arrive close together (that is what the queue is for); autoplay blocked because nothing was clicked; leaving `TTS_ENABLED = false`.

### T-34: Live meeting highlights (auto-detected)

**Goal:** while people talk, decisions, action items, questions and dates pop out of the live captions into a "Highlights (auto-detected)" rail; each one links back to its caption line, and the recap lists them apart from the backend summary.

**Depends on:** T-14, T-21. **Workstream:** D.

**Files:**
- Create: `frontend/lib/highlights.ts`, `frontend/lib/highlights.test.ts`, `frontend/components/Highlights.tsx`
- Modify: `frontend/components/RoomScreen.tsx`, `frontend/components/SubtitleList.tsx`, `frontend/components/MeetingEndedPanel.tsx`, `frontend/app/globals.css`, `frontend/lib/demo.ts` (one extra demo line, an open question)

**Interfaces:**
- Produces: `type HighlightKind = "action" | "decision" | "question" | "date"`; `type Highlight = {id, lineId, kind, quote, speakerName, own, ts, owner: string | null, when: string | null}`; `detectHighlight(line: SubtitleLine, names?: string[]): Highlight | null` (at most one per line; priority action > decision > question > date); `collectHighlights(lines: SubtitleLine[], names?: string[]): Highlight[]` (caption order; speakers count as names); `captionAnchorId(lineId: string): string` (DOM id of a caption line).
- Rules run in the browser on the text the viewer reads and on the original when it is English or Turkish. English: "I'll / I'm going to" (action, owner = speaker), "can/could/would you ...", "please ..." (action, owner = a participant named in the line, else none), "let's / we should / we'll / decided / agreed" (decision; "let's start the meeting" and similar meeting chores do not count), a sentence ending in "?" (question), weekdays, "today/tomorrow/next week", "March 15" (date). Turkish: `-acağım/-eceğim` (action), `-ir misin` (action), `karar`, `anlaştık`, `-malıyız`, `-acağız`, `-alım/-elim` (decision), weekdays, `bugün/yarın`, "15 Mart" (date). Sentences under three words are ignored. No model, no network, no new dependency, no protocol change.
- `SubtitleList` gains an optional prop `marks?: ReadonlyMap<string, HighlightKind>`; each caption `article` gets `id={captionAnchorId(line.id)}`. `HighlightsRail` (desktop right rail), `HighlightsStrip` (below `lg`: a collapsible "Highlights · N" row above the talk button), `HighlightGroups` (recap, grouped by kind) live in `components/Highlights.tsx`. Clicking a highlight scrolls its caption into view and washes it amber for 1.8 s.

- [ ] **Step 1:** Write the failing tests (see Tests), then implement `lib/highlights.ts`.
- [ ] **Step 2:** Add the rail, the phone strip and the caption tags to the room screen; keep every existing prop, label, role and test id.
- [ ] **Step 3:** Add the grouped highlights to the recap, below the summary, clearly labelled as auto-detected and separate from it.
- [ ] **Step 4:** Open `/room/demo?demo=1` at 390 px and 1440 px: 3 to 5 highlights appear while the demo plays; click one and the caption scrolls into view; end the meeting and check the recap. Check once with `prefers-reduced-motion: reduce` (no slide or fade).
- [ ] **Step 5:** Run lint, tests, build.

**Tests:** `lib/highlights.test.ts`:
- English: a request becomes an action with its deadline ("before Friday"); a request goes to the person it names; "I'll ..." goes to the speaker; "let's", "we should" and "we decided" are decisions; an open question; a sentence with only a date.
- English negatives: "let's start the meeting", "Can you hear me?", "Right?", a plain statement, "I'll be honest", "Let me know".
- Turkish: `gönderir misin` with "Cuma'dan önce"; `göndereceğim` with "yarın"; `kararı aldık`, `ayırmalıyız`, `yayınlayalım`; negatives `başlatalım`, `Hazır mısın?`, a thank-you.
- The English original under a Turkish translation is read, the Turkish original under an English one too; a German line gives nothing.
- `collectHighlights` keeps caption order, one per line; the demo meeting yields 3 to 5 highlights of at least three kinds. `captionAnchorId` makes a safe DOM id.

**Verify:** `cd frontend && npm run lint && npm test && npm run build`
Expected: all pass (`17` new tests). Manual: the demo room shows 5 highlights (3 actions, 1 decision, 1 question) and a click scrolls to the caption.

**Definition of done:**
- [ ] Verify command passes; screenshots of the room and the recap at 390 px and 1440 px and a short GIF of highlights appearing in the PR.
- [ ] The rail and the recap say "auto-detected"; the recap keeps highlights apart from the backend summary and action items.
- [ ] `prefers-reduced-motion` respected; no green, no gradients or glow; captions on phones are not crowded (the strip is one row until opened).
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** using `\b` in the patterns (JavaScript's `\b` is ASCII-only and fails next to `ç`, `ş`); calling every question mark a question ("Can you send ..." is an action); treating "let's start" as a decision; quoting the original when the viewer reads a translation; re-running the rules on every render without `useMemo`; claiming the rules understand meaning (they match words, the UI says so).

## Phase 4: Evaluation and report

The course angle: a small, honest evaluation in one table and one slide. Scripts live in `backend/eval/`, results in `backend/eval/results/`. Install the extra packages with `pip install -r requirements-eval.txt`.

### T-26: Evaluation: WER script and recorded test set

**Goal:** measure word error rate (WER) of two Whisper sizes (`base` and `small`) on a small recorded Turkish and English test set.

**Depends on:** T-05. **Workstream:** F.

**Files:**
- Create: `backend/eval/__init__.py`, `backend/eval/metrics.py`, `backend/eval/run_wer.py`, `backend/eval/data/wer/references.csv`, `backend/eval/results/.gitkeep`, `backend/tests/test_eval_metrics.py`

**Interfaces:**
- Produces in `eval/metrics.py`:
  - `normalize_text(text: str) -> str`: maps Turkish capital `İ` to `i` and `I` to `ı` first, then lower-cases, removes punctuation (`[^\w\s]`), collapses whitespace, strips.
  - `compute_wer(references: list[str], hypotheses: list[str]) -> float`: applies `normalize_text` to both lists, then `jiwer.wer(references, hypotheses)`.
- Produces `eval/run_wer.py`: `python -m eval.run_wer --models base small` loads `data/wer/references.csv` (columns `file,language,reference`), transcribes each file with `FasterWhisperTranscriber(model, "cpu", "int8")` (reads the file bytes), and writes `results/wer.csv` with columns `model,language,n_clips,wer,seconds_per_clip` plus a Markdown table to stdout.
- Test set: at least 10 clips per language (20 total), each 3 to 8 seconds, recorded by different team members, sentences about meetings (agenda, deadlines, tasks). The reference text is what was actually said. Keep total audio under 5 MB. The voice clips stay out of the public repo: the team shares them in a team drive folder (open item below). Commit only `references.csv`, the scripts and the result tables; `.gitignore` skips every audio file under `backend/eval/data/`. The team keeps the clips in `backend/eval/data/wer/` locally and the drive folder is the shared copy.

- [ ] **Step 1:** Write the failing tests for `normalize_text` and `compute_wer` (see Tests), then implement `metrics.py`.
- [ ] **Step 2:** Write 10 Turkish and 10 English sentences (varied length, include names and numbers) into `references.csv` planning; record them (phone voice recorder or the app's own recording, saved as WAV, M4A or WebM; the transcriber accepts the formats the app records) and place the files in `backend/eval/data/wer/` locally, then upload them to the team drive folder.
- [ ] **Step 3:** Implement `run_wer.py`.
- [ ] **Step 4:** Run `cd backend && python -m eval.run_wer --models base small` and commit `results/wer.csv` and the stdout table into the PR description.

**Tests:** `tests/test_eval_metrics.py`:
- `test_normalize_text_handles_turkish_capitals`: `normalize_text("IŞIK İyi!")` equals `"ışık iyi"`.
- `test_normalize_text_strips_punctuation_and_spaces`: `"  Hello,   world! "` gives `"hello world"`.
- `test_compute_wer_perfect_is_zero`.
- `test_compute_wer_one_substitution`: reference `"a b c d"`, hypothesis `"a b x d"` gives `0.25`.
- `test_references_csv_is_well_formed`: every row has a file that exists locally (the test is skipped when `eval/data/wer/` has no audio, so CI stays green) and language in `{"tr","en"}`; at least 10 rows per language.

**Verify:** `cd backend && python -m pytest -q tests/test_eval_metrics.py && python -m eval.run_wer --models base small`
Expected: `5 passed` (`4 passed, 1 skipped` on a machine without the clips), then a Markdown table with four rows (2 models x 2 languages) and `results/wer.csv` written.

**Definition of done:**
- [ ] Verify command passes; `results/wer.csv` has four data rows.
- [ ] 20 clips with correct references exist locally and in the team drive folder, total under 5 MB; no audio file is committed.
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** computing WER without normalization (punctuation and capitals inflate the error); the Python `lower()` turning `I` into `i` for Turkish; references that are what you meant to say instead of what you said; clips of silence at the start.

### T-27: Evaluation: BLEU script and sentence set

**Goal:** measure BLEU (sacrebleu) for NLLB on a small Turkish to English and English to Turkish sentence set.

**Depends on:** T-06. **Workstream:** F.

**Files:**
- Create: `backend/eval/run_bleu.py`, `backend/eval/data/bleu/pairs.csv`, `backend/tests/test_eval_bleu.py`
- Modify: `backend/eval/metrics.py` (add `compute_bleu`)

**Interfaces:**
- Produces in `eval/metrics.py`: `compute_bleu(references: list[str], hypotheses: list[str]) -> float`: `sacrebleu.corpus_bleu(hypotheses, [references]).score`.
- Produces `eval/run_bleu.py`: `python -m eval.run_bleu` reads `data/bleu/pairs.csv` (columns `tr,en`; at least 30 meeting-style sentence pairs written or checked by a Turkish-English speaker), translates `tr` to `en` and `en` to `tr` with `NllbTranslator`, and writes `results/bleu.csv` with columns `direction,n_sentences,bleu,sacrebleu_signature` plus a Markdown table to stdout. The signature comes from `sacrebleu.BLEU().get_signature()`.
- Note: 30 sentences is a tiny test set; the report must say BLEU on so few sentences is only indicative.

- [ ] **Step 1:** Write failing tests (see Tests); implement `compute_bleu`.
- [ ] **Step 2:** Create `pairs.csv` with 30 sentence pairs (agenda, deadlines, tasks, small talk). Do not copy sentences from published test sets without checking their license.
- [ ] **Step 3:** Implement `run_bleu.py` and run it.
- [ ] **Step 4:** Commit `results/bleu.csv`; paste the table into the PR.

**Tests:** `tests/test_eval_bleu.py`:
- `test_compute_bleu_identical_is_100`: identical lists of two sentences give `100.0`.
- `test_compute_bleu_different_is_lower`: a changed hypothesis scores below `100.0`.
- `test_pairs_csv_is_well_formed`: header `tr,en`, at least 30 rows, no empty cells.

**Verify:** `cd backend && python -m pytest -q tests/test_eval_bleu.py && python -m eval.run_bleu`
Expected: `3 passed`, then a table with two rows (`tr->en`, `en->tr`) and `results/bleu.csv` written.

**Definition of done:**
- [ ] Verify command passes; `results/bleu.csv` has two rows with signatures.
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** passing the references as a plain list instead of a list of lists (`[references]`); mixing the direction of the columns; scoring tokenized text; reporting BLEU without the signature.

### T-28: Evaluation: latency measurement

**Goal:** measure end-to-end latency (utterance received to last translation sent) through the real pipeline, for Whisper `small` and `base`.

**Depends on:** T-10, T-26. **Workstream:** F.

**Files:**
- Create: `backend/eval/run_latency.py`, `backend/tests/test_eval_latency.py`
- Modify: `backend/eval/metrics.py` (add `summarize_latencies`)

**Interfaces:**
- Produces in `eval/metrics.py`: `summarize_latencies(values_ms: list[int]) -> dict[str, float]` with keys `n`, `mean`, `p50`, `p90`, `max` (p-values by nearest-rank on the sorted list; empty list gives all zeros).
- Produces `eval/run_latency.py`: `python -m eval.run_latency --models base small --runs 3` starts the app in-process (`TestClient(create_app(Settings(...)))`) with real models, joins two clients (`tr`, `en`), sends each clip from `data/wer/` (Turkish clips as speaker `tr`) `--runs` times after one warm-up utterance that is not counted, reads `timings_ms` from the received `translation` messages and writes `results/latency.csv` with columns `model,n,mean_ms,p50_ms,p90_ms,max_ms,stt_mean_ms,translate_mean_ms` plus a Markdown table. It prints whether the p50 `total` meets the 3000 ms target from DESIGN.md section 9.

- [ ] **Step 1:** Write failing tests for `summarize_latencies` (see Tests), then implement it.
- [ ] **Step 2:** Implement `run_latency.py`.
- [ ] **Step 3:** Run it on your own laptop; note the machine (chip, RAM, OS) in the CSV header comment or the PR.
- [ ] **Step 4:** Commit `results/latency.csv`.

**Tests:** `tests/test_eval_latency.py`:
- `test_summarize_latencies_basic`: `[100, 200, 300, 400, 500]` gives `n == 5`, `mean == 300`, `p50 == 300`, `p90 == 500`, `max == 500`.
- `test_summarize_latencies_empty`: all zeros.
- `test_summarize_latencies_single_value`.

**Verify:** `cd backend && python -m pytest -q tests/test_eval_latency.py && python -m eval.run_latency --models base small --runs 3`
Expected: `3 passed`, then a two-row table and `results/latency.csv` written, followed by a line stating whether the 3000 ms target is met.

**Definition of done:**
- [ ] Verify command passes; `results/latency.csv` committed with the machine description.
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** counting model loading in the numbers (warm up first); measuring with other heavy programs open; averaging only the mean (report p50 and p90 too); running with `MOCK_MODELS=1` by accident.

### T-29: Evaluation report: table and slide

**Goal:** one results table and one slide outline in `docs/EVALUATION.md` built from the three result files.

**Depends on:** T-26, T-27, T-28. **Workstream:** F.

**Files:**
- Create: `docs/EVALUATION.md`

**Interfaces:** reads `backend/eval/results/wer.csv`, `bleu.csv`, `latency.csv`.

- [ ] **Step 1:** Write `docs/EVALUATION.md` with sections: Setup (machine, models, versions), Method (how WER, BLEU and latency were measured, test set sizes), Results (one combined table: WER per model per language, BLEU per direction, latency p50 and p90 per model), Discussion (three honest sentences: what worked, what failed, limits of a 20-clip and 30-sentence test), and Slide (title, the table, three bullets, one sentence takeaway).
- [ ] **Step 2:** Copy every number from the CSV files, never from memory.
- [ ] **Step 3:** Ask one teammate to check that each number matches its CSV.

**Tests:** manual: a teammate compares every number in `docs/EVALUATION.md` with the three CSV files.

**Verify:** `grep -c "^## " docs/EVALUATION.md`
Expected: at least `5` (Setup, Method, Results, Discussion, Slide).

**Definition of done:**
- [ ] Verify command passes.
- [ ] A teammate checked each number against its CSV.
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** rounding differently in the table and the slide; presenting BLEU from 30 sentences as precise; forgetting the machine description.

## Phase 5: Demo preparation

### T-30: Final integration test with real models

**Goal:** the full demo scenario from DESIGN.md section 2 works on the demo machines, including summary and optional read-aloud.

**Depends on:** T-15, T-19. **Workstream:** All.

**Files:**
- Create: `docs/FINAL-CHECK.md`
- Modify: any file to fix bugs found

**Interfaces:** none new.

- [ ] **Step 1:** On the demo laptop, do a fresh clone into a new folder and follow `README.md` from zero (this proves the instructions work). Note every place you got stuck and fix the README.
- [ ] **Step 2:** Start backend and frontend with real models and keys (Gemini and ElevenLabs keys in local `.env` files).
- [ ] **Step 3:** Run the demo scenario three times on this one laptop with three browser windows (a normal window, a private window, and a second browser), each joined as a different participant, headphones on to avoid echo: join, 6 utterances each way, end meeting, download transcript, read the summary. Use a new room name each run (`demo-1`, `demo-2`, `demo-3`): a room whose meeting ended refuses new joins. When T-25 is `DONE`, switch on read-aloud once as well.
- [ ] **Step 4:** Test the offline fallback: remove `GEMINI_API_KEY`, repeat the end of meeting, confirm the extractive summary and its label.
- [ ] **Step 5:** Record results and bugs in `docs/FINAL-CHECK.md`; fix every bug that breaks the scenario.
- [ ] **Step 6:** Run the full CI commands one last time: backend `python -m pytest -q && ruff check .`, frontend `npm run lint && npm test && npm run build`.

**Tests:** the manual scenario, plus the full automated suites.

**Verify:** `cd backend && python -m pytest -q && ruff check . && cd ../frontend && npm run lint && npm test && npm run build`
Expected: all green. `docs/FINAL-CHECK.md` lists three scenario runs, all passing.

**Definition of done:**
- [ ] Verify command passes; three full scenario runs recorded.
- [ ] A fresh-clone setup following only `README.md` succeeded.
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** testing only on your own machine; leaving mock mode on; a stale `.env` hiding a README gap; speaker echo (use headphones or sit apart).

### T-31: Demo script, slides outline, demo-day checklist

**Goal:** one file, `docs/DEMO.md`, with a timed demo script, a slides outline that includes the evaluation slide, a rehearsal plan, and a checklist with fallbacks for the morning of the presentation.

**Depends on:** T-30, T-29. **Workstream:** F.

**Files:**
- Create: `docs/DEMO.md`

**Interfaces:** none.

- [ ] **Step 1:** Write the section `## Demo script`: a 3-minute live script (who says what, in which language, with the expected subtitle). Use a new room name for every run (`demo-1`, `demo-2`, ...), because a room whose meeting ended takes no new joins.
- [ ] **Step 2:** Write `## Slide outline`: problem, architecture diagram from DESIGN.md, models, live demo, evaluation slide from `docs/EVALUATION.md`, limitations and next steps, team and roles. Fill in who presents from the open item.
- [ ] **Step 3:** Write `## Rehearsal`: two full run-throughs with a timer (note the real durations), speaker positions, and a backup screen recording of one good run (kept outside git; note its path).
- [ ] **Step 4:** Write `## Morning checklist` with at least 10 `- [ ]` items: laptop charged and adapter, backend started 10 minutes early and warmed up with one utterance, frontend running, microphone permission granted, volume and headphones, `.env` keys present, disk space, Wi-Fi state, phone hotspot ready (summary and read-aloud need internet), slides open, backup recording ready.
- [ ] **Step 5:** Write `## If something fails`: a table with one row per failure: Gemini or ElevenLabs fails (turn read-aloud off, use the extractive summary), microphone blocked (allow it in the address bar, or use the second browser), models too slow (`WHISPER_MODEL=base`), network down (everything except summary and read-aloud works offline), total failure (play the backup recording and show the evaluation slide).
- [ ] **Step 6:** Run the checklist once the day before and note the date in the file.

**Tests:** manual; the checklist was executed once and the date is noted.

**Verify:** `grep -c "^## " docs/DEMO.md && grep -c "\[ \]" docs/DEMO.md`
Expected: at least `5`, then at least `10`.

**Definition of done:**
- [ ] Verify command passes; two timed rehearsals and one dry run of the checklist noted in the file.
- [ ] A screen recording of one good run exists outside git (path noted in the file, not committed).
- [ ] After the PR is merged, the row is set to `DONE` by a direct one-row push to `main` (`AGENTS.md` section 3, step 11).

**Common mistakes:** a demo script that depends on the network; slides full of text; skipping the backup recording; first-time model downloads on the presentation Wi-Fi (download everything beforehand); forgetting the models load on the first utterance (warm up); reusing a room name after End meeting.

## Phase 6: Make the professor say "wow"

The first plan is done, but the plan was only a draft: the product is judged by how it looks and works in the live demo, not by ticked rows. Phase 6 adds the features people remember. Anyone can take any `TODO` task (claim it as in `AGENTS.md` section 2). Rules for every task here:

- **Look at real products first.** Before building, open the closest real products in a browser (Google Meet, Zoom, Microsoft Teams, Jitsi Meet, Whereby, Wordly, Otter) and note in the PR what you took from them. The bar is "looks like a funded product", not "it works".
- **Show it.** Every PR has screenshots at 390 px and 1440 px and, for anything that moves, a short GIF or video.
- **Stay out of the files a running task owns.** T-35, T-36, T-37 and T-38 are rewriting the microphone, the home screen, the room screen and the translation speed right now. Until they are `DONE`, build new features as new components and new files, and leave a one-line note in the PR where they plug into `RoomScreen.tsx`; whoever merges last wires them in.
- **Keep the stack.** No database, no authentication. WebRTC is still out. Gemini and ElevenLabs keys stay in your own `backend/.env`.

### T-35: Hands-free microphone (tap to listen, auto sentence cut)

**Goal:** nobody holds a button. One tap turns the microphone on; speech is cut into sentences automatically when the speaker pauses (voice activity detection in the browser); each sentence goes out as one `utterance`; a second tap (or Space) turns it off. A live level meter shows the mic is hearing you.

**Depends on:** T-14. **Workstream:** D. **Owner:** Alparslan (in progress).

**Files:** `frontend/lib/useRecorder.ts`, a new `frontend/lib/` segmenter module with tests, `frontend/components/PushToTalkButton.tsx`, `docs/DESIGN.md` (push-to-talk sections).

**Verify:** `cd frontend && npm run lint && npm test && npm run build`; two tabs, one tap, two spoken sentences arrive as two translated captions.

### T-36: Home and join screen redesign

**Goal:** one focal point: a live, looping demo of captions flowing between two languages is the hero; one short headline; a compact join form. Built after studying the landing pages of Meet, Jitsi, Whereby, Zoom and Wordly.

**Depends on:** T-21. **Workstream:** D. **Owner:** Alparslan (in progress).

**Files:** `frontend/app/page.tsx`, `frontend/components/JoinForm.tsx`, `CaptionSample.tsx`, `frontend/app/home.css`.

### T-37: Room screen redesign from real products

**Goal:** the room looks like a real meeting product: captions as the hero, clear speaker labels, original and translation distinguished at a glance, the microphone as the centrepiece, all teammates' features (invite, search, highlights, read-aloud, download) kept.

**Depends on:** T-21. **Workstream:** D. **Owner:** Alparslan (in progress).

**Files:** `frontend/components/RoomScreen.tsx`, `SubtitleList.tsx`, `Highlights.tsx`, `ParticipantList.tsx`, `SpeakerChip.tsx`, `MeetingEndedPanel.tsx`, `frontend/app/globals.css`.

### T-38: Faster translation (target under 2 s per sentence)

**Goal:** today a short sentence takes 9 to 12 s on a laptop (translation is about 80% of it). Bring it under 2 s, ideally about 1 s, with no visible loss in quality (CTranslate2 NLLB, greedy decoding, threads, warm models at startup; measured, before/after table).

**Depends on:** T-10. **Workstream:** B. **Owner:** Alparslan (in progress).

**Files:** `backend/app/translate.py`, `stt.py`, `config.py`, `services.py`, requirements, `docs/EVALUATION.md`, `docs/TECH-NOTES.md`.

### T-39: Stage mode: projector screen with giant live captions and live audience counter

**Goal:** a page made for the projector. A live counter shows the audience reading along by language ("52 reading in Türkçe · 23 in English · 5 in Deutsch"), updating as phones join (T-40). The class watches the meeting on the big screen: huge captions, the speaker's name and colour, the original and its translation side by side (two languages at once), new lines sliding in, a soft "listening" pulse when someone talks, the room's QR code (T-40) in a corner. It joins the room as a silent viewer: no microphone, it does not appear as a speaker.

**Depends on:** T-37 (styling), works on main today. **Workstream:** D.

**Files:**
- Create: `frontend/app/room/[roomId]/stage/page.tsx`, `frontend/components/StageScreen.tsx`, `frontend/lib/stage.ts` and `stage.test.ts` (layout logic: which lines show, how many fit, two-language pairing).
- Modify: backend only if a viewer flag is needed: `join` gains optional `viewer: bool` (default `false`); a viewer receives every `translation` and `transcript` broadcast in the language pair the stage shows and is listed apart in `participants` (document it in `docs/DESIGN.md` section 6, add tests).

**Steps:**
- [ ] Study how Google Meet, Zoom and Teams show captions full screen and how live-caption products (Wordly, Otter) show a "viewer" page; note it in the PR.
- [ ] Build the page with the demo data first (`?demo=1`), then wire the live socket.
- [ ] Two languages side by side at 1920x1080 and readable from the back of a classroom (caption at least 48 px).
- [ ] `prefers-reduced-motion`: no slide, lines appear in place.

**Verify:** `cd frontend && npm run lint && npm test && npm run build`; open `/room/<name>/stage` on a second screen during a two-person meeting; screenshots at 1920x1080 and 1440x900 plus a GIF.

**Definition of done:** stage page works live; the viewer is not counted as a speaker; screenshots and GIF in the PR; row set to `DONE` after merge.

### T-40: The whole audience joins from their phones (QR, 80 people)

**Goal:** during the presentation the whole room (about 80 people) scans a QR code on the projector; a light "audience" join page opens on each phone (room filled in, pick a language, optional name, no microphone), and everyone reads the meeting live on their own phone in their own language. This is the moment the audience experiences the product instead of watching it.

**Depends on:** T-33 (HTTPS tunnel for phones). **Workstream:** D.

**Files:**
- Create: `frontend/components/JoinQr.tsx`, `frontend/lib/qr.ts` (or a small, well-maintained QR library: name it and its licence in the PR), tests for the URL it encodes (uses the invite link builder in `frontend/lib/invite.ts`).
- Modify: nothing owned by T-36/T-37; leave the plug-in point note for `RoomScreen.tsx` and the stage page.

**Steps:**
- [ ] The QR encodes the public tunnel URL when the page runs behind the T-33 tunnel and the local network address otherwise; show the URL as text under it.
- [ ] Audience members join as viewers (no microphone, not listed as speakers; `join` gains `viewer: bool`, shared with T-39), and `max_participants` no longer limits viewers.
- [ ] Load test before the demo: a script opens 80 viewer WebSockets across three languages against the real backend and measures that every viewer gets each translation within 1 s of the first one (translation runs once per language, so 80 viewers must not slow the pipeline); put the numbers in the PR.
- [ ] Test on two real phones (one iPhone, one Android) through the tunnel: scan, join, read captions in a different language than the speaker.

**Verify:** lint, test, build; a phone photo or screen recording of the scan and the live captions on the phone in the PR.

### T-41: Live AI meeting assistant panel

**Goal:** an assistant panel beside the captions that works during the meeting, not only at the end:
1. **Live summary** that refreshes every 30 to 60 s, shown to each person in their own language.
2. **Decisions and action items** with owners ("Doruk: send the slides by Friday"), collected as people talk.
3. **Ask the meeting:** anyone types a question ("what did we decide about the budget?") and gets an answer from what was said so far, in their language.

**Depends on:** T-18. **Workstream:** E.

**Files:**
- Create: `backend/app/assistant.py`, `backend/tests/test_assistant.py`, `frontend/components/AssistantPanel.tsx`, `frontend/lib/assistant.ts` with tests.
- Modify: `backend/app/main.py` (new messages), `backend/app/protocol.py`, `frontend/lib/protocol.ts`, `frontend/lib/roomState.ts`, `docs/DESIGN.md` section 6.

**Interfaces:** client `ask` (`question: str`, `question_id: str`); server `live_summary` (`language`, `text`, `decisions: str[]`, `action_items: {owner: str|null, task: str, due: str|null}[]`, `ts`), `answer` (`question_id`, `language`, `text`). Gemini when a key exists; without a key the panel says "AI assistant needs a Gemini key" and the rest of the app works.

**Steps:**
- [ ] Mock Gemini in every test; one live Gemini check by hand with your own free key.
- [ ] Rate-limit the live summary (at most one Gemini call per room per 30 s) and run it off the event loop.
- [ ] Panel design: study how Otter, Fireflies and Zoom AI Companion show live notes; note it in the PR.

**Verify:** `cd backend && python -m pytest -q && ruff check .`; `cd frontend && npm run lint && npm test && npm run build`; a GIF of the panel updating during a meeting and an answered question.

### T-42: "Who is talking" live indicators

**Goal:** the moment someone starts speaking, everyone sees it: their avatar and name glow with a live level ring, and a "Serenay is speaking…" line with three moving dots appears where their caption will land, so the 1-2 s wait for the translation feels alive instead of empty.

**Depends on:** T-35 (the microphone already knows when speech starts and stops). **Workstream:** B and D.

**Files:**
- Modify: `backend/app/protocol.py`, `backend/app/main.py` (relay a new client message `speaking` with `active: bool` to everyone else in the room as `speaking` with `participant_id`, `name`, `active`; rate-limited; tests), `frontend/lib/protocol.ts`, `roomState.ts`, `docs/DESIGN.md` section 6.
- Create: `frontend/components/SpeakingIndicator.tsx` with tests for the state logic.

**Verify:** backend and frontend checks; a GIF with two tabs showing the indicator before the caption arrives.

### T-43: Meeting analytics on the recap

**Goal:** the end screen tells the story of the meeting with charts: talk time per person (bar or donut), language split, sentences per minute over time, longest monologue, number of translations made, average translation latency (from `timings_ms`). Animated in, readable in a screenshot.

**Depends on:** T-19. **Workstream:** D.

**Files:** Create `frontend/lib/analytics.ts` with tests and `frontend/components/MeetingAnalytics.tsx` (SVG, no chart library unless you name it and its size in the PR); plug-in note for `MeetingEndedPanel.tsx`.

**Verify:** lint, test, build; recap screenshots at 390 px and 1440 px after a demo meeting.

### T-44: Live emoji reactions from phones on the stage

**Goal:** audience phones (T-40) get a row of reaction buttons (👏 😂 😮 ❤️ 🔥); every tap floats up on the projector stage (T-39) like a live stream, with a burst when many people react at once. Eighty people reacting together makes the room part of the demo.

**Depends on:** T-39, T-40. **Workstream:** B and D.

**Files:** backend: a `react` client message (`emoji` from a fixed list) relayed to stage viewers as `reaction` (`emoji`, `count` batched every 250 ms per room, rate-limited per sender), tests; frontend: `frontend/components/Reactions.tsx` (phone buttons) and `ReactionLayer.tsx` (stage overlay, CSS animation, `prefers-reduced-motion` shows a counter instead), tests for the batching logic; `docs/DESIGN.md` section 6.

**Verify:** checks pass; a load script sends 80 reactions per second for 10 s without lag on the stage; a GIF of the stage with reactions in the PR.

### T-45: Dubbing mode: each speaker heard in a distinct translated voice

**Goal:** turn read-aloud (T-25) into a "dubbing" experience: each speaker gets their own consistent ElevenLabs voice (male/female, distinct timbres) in the listener's language, a small "dubbed" badge on the caption being spoken, and a volume ducking so voices do not overlap.

**Depends on:** T-25. **Workstream:** E.

**Files:** `backend/app/tts.py` (voice per speaker, stable for the meeting), `frontend/lib/audioQueue.ts`, a new badge component; tests with the mock synthesizer.

**Verify:** checks pass; a short video with two speakers and two distinct dubbed voices.

### T-46: Launch trailer video for the demo opening

**Goal:** a 30 to 45 s product trailer shown before the live demo: the problem (people who do not share a language), the product in motion (real screen recordings of the new screens), the numbers from `docs/EVALUATION.md`, the team. Make it feel like a product launch.

**Depends on:** T-36, T-37 (record the final screens). **Workstream:** All.

**Files:** none in the app; put the source project and the exported MP4 in the team drive, and link them from `docs/DEMO.md`.

**Verify:** the video plays on the demo laptop and the projector; linked from `docs/DEMO.md`.


### T-47: Subtitle file download (.srt and .vtt)

**Goal:** the transcript also downloads as a subtitle file, so a Zoom or screen recording of the meeting can carry the translated captions in any video player or editor. One file per language, the same choice as the text transcript.

**Depends on:** T-16, T-19. **Workstream:** C and D.

**Files:**
- Modify: `backend/app/rooms.py` (`Room.created_at`, set when the room is created), `backend/app/transcript_export.py`, `backend/app/main.py` (`format` query parameter), `frontend/lib/transcriptUrl.ts`, `frontend/components/MeetingEndedPanel.tsx`, `docs/DESIGN.md` section 7.
- Create: `backend/tests/test_transcript_subtitles.py`.

**Interfaces:**
- `GET /rooms/{room_id}/transcript?lang=xx&format=txt|srt|vtt` (default `txt`, unchanged). `srt` is served as `application/x-subrip`, `vtt` as `text/vtt`, both UTF-8, file name `transcript-<room>-<lang>.<format>`. Any other format gives 400.
- `render_transcript_srt(entries, language, start_ts) -> str` and `render_transcript_vtt(entries, language, start_ts) -> str`. Cue start = entry `ts` minus `start_ts` (the room's `created_at`), never below 0. Cue end = start plus a reading time of `len(text) / 15` seconds clamped to 1.5 to 7 s, cut at the next cue's start, and always at least 0.5 s after its own start. Cue text: `Speaker: text` in `language`, source text as fallback (same rule as the text transcript).
- `buildTranscriptUrl(baseUrl, roomId, language, format = "txt")`: `txt` keeps today's URL.

- [ ] **Step 1:** Write failing tests (see Tests), then implement the two renderers and `created_at`.
- [ ] **Step 2:** Add the `format` parameter to the endpoint.
- [ ] **Step 3:** Add ".srt" and ".vtt" download links next to "Download transcript" on the end screen.
- [ ] **Step 4:** Download one `.srt` after a demo meeting and open it in a video player (VLC or the browser with a `<track>`); note the result in the PR.

**Tests:** `backend/tests/test_transcript_subtitles.py`: SRT numbering and `HH:MM:SS,mmm` times; VTT header and `HH:MM:SS.mmm` times; cue end cut at the next cue; the 1.5 s floor and 7 s cap; translation with source fallback; endpoint content types, file names and 400 on an unknown format. Frontend: `buildTranscriptUrl` with and without `format`.

**Verify:** `cd backend && python -m pytest -q && ruff check . && cd ../frontend && npm run lint && npm test && npm run build`

**Common mistakes:** timestamps relative to the first caption instead of the room start (the captions drift from the recording); a comma in VTT times or a dot in SRT times; forgetting the blank line between cues.

### T-48: Live meeting clock in the room header

**Goal:** the room header shows how long the meeting has been running (`12:34`, `1:02:09` past an hour), the same for everyone in the room, so the host can keep to time.

**Depends on:** T-37. **Workstream:** C and D.

**Files:**
- Modify: `backend/app/protocol.py` and `backend/app/main.py` (`joined` gets `started_at`, the room's `created_at` from T-47), `frontend/lib/protocol.ts`, `frontend/lib/roomState.ts`, `frontend/components/RoomScreen.tsx` (the top line), `docs/DESIGN.md` section 6.
- Create: `frontend/lib/meetingClock.ts`, `frontend/lib/meetingClock.test.ts`.

**Interfaces:**
- `joined` gains `started_at: float` (Unix seconds). Older servers without it: the clock counts from the moment this client joined.
- `formatElapsed(seconds: number): string`: `m:ss` under an hour, `h:mm:ss` from one hour, negative values (clock skew) shown as `0:00`.
- The clock ticks once a second, has an accessible label ("Meeting time 12 minutes"), is not announced every second, and stays visible at 390 px.

- [ ] **Step 1:** Write failing tests for `formatElapsed` and for `started_at` in the joined state, then implement.
- [ ] **Step 2:** Send `started_at` from the backend (test in the join tests).
- [ ] **Step 3:** Show the clock in the room top line; screenshots at 390 px and 1440 px.

**Verify:** `cd backend && python -m pytest -q && ruff check . && cd ../frontend && npm run lint && npm test && npm run build`

**Common mistakes:** each client counting from its own join (late joiners see a different time); a timer that re-renders the whole room every second (keep the tick inside the clock component); `aria-live` on the ticking text.


### T-49: Live camera video between speakers (WebRTC)

**Goal:** a meeting needs faces. Without them the room looks like a caption tool, not a meeting. Speakers in a room see each other's camera tiles; the captions stay in the cinema style at the bottom; the active speaker's tile glows (reuse the T-42 speaking signal); the stage (projector) screen shows the current speaker's video above the giant captions. Audience viewers on `/listen` never send a camera and only see captions.

**Depends on:** T-37, T-42 (and T-39 for the stage part). **Workstream:** B and D.

**Design decisions (fixed, do not reopen):**
- Peer-to-peer WebRTC mesh, **video only**. No WebRTC audio: everyone is in the same hall, so sending audio would echo. Translation keeps using the existing hands-free microphone pipeline (T-35); the same `getUserMedia` stream may be reused (ask for audio and video once, send only the video track to peers, keep the audio track for `useHandsFreeMic.ts`).
- Signaling goes over the existing room WebSocket. The server only relays; it never touches media.
- At most 4 cameras per room. Further speakers join without video (they still see the tiles). Viewers never send or receive video, except the stage, which only receives.
- STUN: a public server (`stun:stun.l.google.com:19302`) for the demo. Devices on different networks may need a TURN server (free tiers exist); for the presentation the speaker laptops should be on the same Wi-Fi. TURN is optional, read from env vars (`NEXT_PUBLIC_TURN_URL`, `NEXT_PUBLIC_TURN_USERNAME`, `NEXT_PUBLIC_TURN_CREDENTIAL`), documented in `frontend/.env.local.example` with empty values, and never committed with a real secret.
- A camera that is denied, missing or busy must never block the microphone or the captions: the room works exactly as before, with a small "Camera off" state and a way to retry.
- It must look like a real product: before designing, open Google Meet and Zoom (and Jitsi) in the browser and study their tile layouts (1, 2, 3 and 4 tiles, the active speaker highlight, the name label, the camera-off avatar tile); note what you copied in the PR. 390 px phone and desktop layouts both; `prefers-reduced-motion` respected (no tile animations, no glow pulse).

**Files:**
- Modify: `backend/app/protocol.py`, `backend/app/main.py` (relay the new messages below to exactly one participant, rate-limited, camera cap; viewers and the stage may not send them), `frontend/lib/protocol.ts`, `frontend/lib/roomState.ts`, `frontend/lib/useRoomSocket.ts`, `frontend/lib/useViewerSocket.ts` (stage receives only), `frontend/lib/useHandsFreeMic.ts` (expose the shared stream), `frontend/components/RoomScreen.tsx`, `frontend/components/cinema/ControlDock.tsx` (camera button), `frontend/components/cinema/PeopleRow.tsx` (tiles), `frontend/components/StageScreen.tsx` (speaker video above the captions), `frontend/app/globals.css`, `docs/DESIGN.md` section 6, `frontend/.env.local.example`.
- Create: `frontend/lib/peerMesh.ts` (peer connection manager: one `RTCPeerConnection` per remote speaker, offer/answer/ICE handling, cleanup), `frontend/lib/useCamera.ts` (permission, on/off, error state), `frontend/lib/peerMesh.test.ts`, `frontend/components/cinema/VideoTile.tsx`, `backend/tests/test_camera_signaling.py`.

**Interfaces** (add all of them to `docs/DESIGN.md` section 6, in both tables):
- Client to server: `camera` `{on: bool}` (my camera started or stopped; the server stores it per participant and counts cameras); `rtc_offer` `{to: participant_id, sdp: str}`; `rtc_answer` `{to: participant_id, sdp: str}`; `rtc_ice` `{to: participant_id, candidate: object}`.
- Server to client: the same three `rtc_*` messages with `from: participant_id` instead of `to`, delivered only to the `to` participant; `camera` `{participant_id, on}` to everyone in the room except audience phones (stage included), also after `joined` for every camera already on (so a late joiner knows who to call).
- Limits: more than 4 cameras on gives `error` code `camera_limit` to the sender and `camera: on` is not relayed; `rtc_*` to an unknown, ended or self `to` is dropped silently; `sdp` and `candidate` are size-capped (for example 16 KB) and rate-limited per sender (for example 30 messages a second, extra ones dropped without an error); `rtc_*` and `camera` from a viewer or the stage are `bad_message`; after `end_meeting` nothing is relayed.
- Who calls whom: the participant with the larger `participant_id` string sends the offer, so two peers never offer at once. The stage is a receive-only peer: it offers nothing and answers the current speaker's offer (decide in the design note how the speaker learns the stage exists, for example the stage sends `camera`-style `{on: false}` presence, or the speaker offers to the stage when it appears in the relayed `participants` list).
- Stage: shows the video of the person from the T-42 `speaking` state (falls back to the last speaker, then to the first camera), with a quick cross-fade between speakers, above the giant captions; no video yet means the stage looks exactly like today.

- [ ] **Step 1:** Study Google Meet, Zoom and Jitsi tiles in the browser; write the layout decision (tile grid for 1 to 4, active speaker glow, name label, camera-off avatar) in the PR description before coding the UI.
- [ ] **Step 2:** Write failing backend tests (`test_camera_signaling.py`): relay to one participant only, unknown `to` dropped, self `to` dropped, fifth camera gets `camera_limit`, viewer and stage senders get `bad_message`, oversized `sdp` rejected, rate limit drops extras, `camera` state sent to a late joiner, camera cleared when the person leaves. Then implement `protocol.py` and `main.py`.
- [ ] **Step 3:** Update `docs/DESIGN.md` section 6 and `frontend/lib/protocol.ts` with the new messages and their runtime guards.
- [ ] **Step 4:** Write tests for `peerMesh.ts` with a fake `RTCPeerConnection` (offer direction rule, ICE candidates queued until the remote description is set, peer closed when the person leaves or turns the camera off, cap respected), then implement it and `useCamera.ts`.
- [ ] **Step 5:** Add the camera button to the control dock (on, off, denied, no camera states; accessible labels; keyboard shortcut in `roomShortcuts.ts`) and the video tiles to the room; the speaking glow reuses `useSpeakingIds.ts`.
- [ ] **Step 6:** Stage: show the speaker video above the giant captions; viewers on `/listen` get no video code path at all.
- [ ] **Step 7:** Add the optional TURN env vars to `frontend/.env.local.example` and a short "network" note to `docs/DEMO.md` (same Wi-Fi, how to enable TURN).
- [ ] **Step 8:** Real check with two browsers (or a laptop and a phone on the same Wi-Fi): two camera tiles plus captions, the glow moving between speakers, the stage view, a denied-permission run, 390 px and 1440 px screenshots (or a GIF); attach them to the PR.

**Tests:** backend `backend/tests/test_camera_signaling.py` as in Step 2; frontend `peerMesh.test.ts` and `roomState` tests for `camera` messages; a test that a denied camera leaves the microphone state untouched.

**Verify:** `cd backend && python -m pytest -q && ruff check . && cd ../frontend && npm run lint && npm test && npm run build`; then the real two-browser check of Step 8 with screenshots or a GIF of two camera tiles plus captions, and one of the stage view.

**Common mistakes:** sending WebRTC audio too (echo in the hall and a second copy of the voice that Whisper hears); both sides sending an offer at once (glare); adding ICE candidates before the remote description is set; not stopping camera tracks and closing peers on leave (the camera light stays on); asking `getUserMedia` twice for the microphone (two permission prompts, two streams); letting a denied camera show a blocking error; hard-coding a TURN password in the repo; tile animations that ignore `prefers-reduced-motion`.


---


## Open items

Fill these in; leave the list in place so everyone sees what is still open.

| Item | Status | Value |
| --- | --- | --- |
| Project due date | OPEN | unknown, ask the instructor, fill in here |
| Grading deliverables (code, report, slides, video?) | OPEN | unknown, ask the instructor, fill in here |
| Third language for the bonus (T-22) | DECIDED | German `de` (enabled in T-22) |
| Who presents, and who runs the demo laptop | OPEN | decide as a team |
| Team drive folder for the evaluation voice clips (T-26) | OPEN | create a shared folder, put its link here |
| Bugs found in T-15 and T-30 that are not fixed yet | OPEN | Whisper `small` hears "Bütçe" as "Büyükçe" (keep that sentence out of the demo, T-31). Fixed: the summary label now says "AI summary failed" when a key exists but the call fails (`fix/summary-fallback-label`); the home page copy names German too. Details in `docs/FINAL-CHECK.md` |

