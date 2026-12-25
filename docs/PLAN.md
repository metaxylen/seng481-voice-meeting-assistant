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
- No database, no auth, no WebRTC audio and no media server: camera video between speakers is peer-to-peer (T-49), no voice cloning. Keep every file small and boring.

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
| T-41 | Live AI meeting assistant panel | 6 | Should | T-18 | DONE | Zerda Güngör | task/T-41-ai-assistant | 2026-12-16 |
| T-42 | "Who is talking" live indicators | 6 | Should | T-35 | DONE | Zerda Güngör | task/T-42-speaking-indicator | 2026-12-15 |
| T-43 | Meeting analytics on the recap (talk time, languages, pace) | 6 | Should | T-19 | DONE | Alparslan | fix/recap-analytics | 2026-12-15 |
| T-44 | Live emoji reactions from phones on the stage | 6 | Should | T-39, T-40 | DONE | Alparslan | fix/audience-stage | 2026-12-15 |
| T-45 | Dubbing mode: each speaker heard in a distinct translated voice | 6 | Could | T-25 | DONE | Zerda Güngör | task/T-45-dubbing | 2026-12-15 |
| T-46 | Launch trailer video for the demo opening | 6 | Should | T-36, T-37 | DONE | Alparslan | - | 2026-12-18 |
| T-47 | Subtitle file download (.srt and .vtt) | 6 | Could | T-16, T-19 | DONE | Semiha Çıtırkı | task/T-47-subtitle-download | 2026-12-18 |
| T-48 | Live meeting clock in the room header | 6 | Could | T-37 | DONE | Semiha Çıtırkı | task/T-48-meeting-clock | 2026-12-18 |
| T-49 | Camera signaling and WebRTC mesh engine | 6 | Must | T-37, T-42 | DONE | Yiğit Burak Çetin | task/T-49-camera-video | 2026-12-18 |
| T-50 | Meeting room camera UI | 6 | Must | T-37, T-42 | DONE | Yiğit Burak Çetin | task/T-50-camera-ui | 2026-12-18 |
| T-51 | Stage video, end-to-end multi-device test and demo readiness | 6 | Must | T-49, T-50 | DONE | Alparslan | task/T-51-stage-video | 2026-12-18 |
| T-52 | Live streaming captions while you speak | 6 | Must | T-35, T-38, T-42 | IN PROGRESS | Alparslan | task/T-52-live-partials | 2026-12-18 |
| T-53 | Faster sentence end (adaptive end-of-speech) | 6 | Must | T-35 | IN PROGRESS | Alparslan | task/T-53-faster-end | 2026-12-18 |
| T-54 | Record our own voices for the demo meeting | 6 | Must | - | TODO | - | - | 2026-12-18 |
| T-55 | Live demo rehearsal and backup video | 6 | Must | T-49, T-50 | IN PROGRESS | Alparslan | task/T-55-rehearsal | 2026-12-18 |
| T-56 | Phone audience test with real devices | 6 | Must | T-40, T-49, T-50 | TODO | - | - | 2026-12-18 |
| T-57 | Camera and mic preview on the ready page | 6 | Must | T-50 | IN PROGRESS | Doruk Bayram Kılıç | task/T-57-lobby-preview | 2026-12-18 |
| T-58 | Raise hand and emoji reactions inside the room | 6 | Must | T-44, T-50 | TODO | - | - | 2026-12-18 |
| T-59 | Participant list panel | 6 | Should | T-50 | DONE | Yiğit Burak Çetin | task/T-59-people-panel | 2026-12-18 |
| T-60 | Translated text chat | 6 | Should | T-37, T-06 | DONE | Yiğit Burak Çetin | task/T-60-translated-chat | 2026-12-20 |

## Phases and parallel work

| Phase | Goal | Can run in parallel |
| --- | --- | --- |
| 0 Setup | Both skeletons build; CI is green without models | T-01 and T-03 start together; T-02 after T-01; T-04 after both |
| 1 MVP | Record, transcribe, translate, show subtitles in one room | After T-02: T-05, T-06, T-07 in parallel. After T-07: T-08. T-09 needs T-05, T-06 and T-08. Frontend T-11 (after T-03, T-07), T-13 (after T-03) in parallel with backend work. T-10 needs T-09. T-14 needs T-11, T-12, T-13. Then T-15. |
| 2 Meeting features | Multi-user polish, transcript, summary, errors | T-16 then T-18 (backend); T-20, T-21, T-22 can run any time after their dependencies, in parallel with T-16/T-18; T-17 follows T-16 and T-19 follows T-17 and T-18; T-33 (optional) after T-15 |
| 3 Text-to-speech | ElevenLabs read-aloud | T-23 can start right after T-02, even during Phase 1; T-24 after T-10; T-25 after T-24 |
| 4 Evaluation | WER, BLEU, latency, report | T-26, T-27 start as soon as T-05 and T-06 are DONE; T-28 after T-10 and T-26; T-29 last |
| 5 Demo | Integration test, script, checklist, rehearsal | T-30, then T-31 |
| 6 Wow | What the 80 people in the room see and use: the audience joins on their phones, giant captions on the projector, live reactions, an AI assistant | T-35 to T-38 run now; T-39, T-40, T-41, T-43 start any time (new files, plug-in notes); T-42 after T-35; T-44 after T-39 and T-40; T-45 any time; T-49 (camera engine) and T-50 (camera UI) in parallel after T-37 and T-42; T-51 (stage video and the real-device camera test) after both; T-52 (live interim captions) and T-53 (adaptive end of speech) in parallel, any time after T-35; T-46 last; T-55 and T-56 (real-device work) start now on current `main`; T-57 to T-60 (coding, agent-doable) are independent of each other and of all human tasks |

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
- **Keep the stack.** No database, no authentication. No WebRTC audio and no media server: camera video between speakers is peer-to-peer (T-49). Gemini and ElevenLabs keys stay in your own `backend/.env`.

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


### T-49: Camera signaling and WebRTC mesh engine

**Goal:** the invisible half of live video. After this task every speaker's browser can open its camera, tell the room, and exchange video with every other speaker (and later the projector) over peer-to-peer WebRTC, through a small relay on the existing room WebSocket, with nothing visible on screen yet. T-50 draws the tiles, T-51 puts the speaker on the projector. The audience of 80 never sees this task directly; they see its result: faces in the room that never freeze, never echo, and never break the translation. Video only, no WebRTC audio (everybody is in the same hall: audio would echo and Whisper would hear every voice twice). Audience phones on `/listen` never send, receive or even load any of it.

**Depends on:** T-37, T-42 (both DONE). **Workstream:** C (backend) and D (frontend library). **Parallel work:** T-49 and T-50 are claimed by different people at the same time. T-50 builds against the interface in "The contract" below with a fake, so neither waits for the other. T-51 starts after both are merged.

**Design decisions (fixed, do not reopen; if you think one is wrong, say so in the PR and still build it as written):**
- Peer-to-peer mesh, one `RTCPeerConnection` per pair of people, **video only**. The server only relays text messages; it never touches media. At most 4 cameras per room (`MAX_CAMERAS`, default 4); more speakers join without video and still see the tiles of the others. The room has at most 6 speakers (`MAX_PARTICIPANTS`), so a person has at most 5 connections plus one to the stage.
- **The camera is opened with its own `getUserMedia({ video, audio: false })` call.** The old plan suggested sharing one stream with the microphone. We do not: a missing, blocked or busy camera would then fail the microphone request too, and the microphone is the product. `frontend/lib/useHandsFreeMic.ts` stays untouched in this task (`git diff --stat` must not list it). The two permissions are independent in every browser.
- **Negotiation is "perfect negotiation"** (the pattern from the WebRTC specification, https://www.w3.org/TR/webrtc/#perfect-negotiation-example): both sides may offer at any time; if two offers collide the **polite** side rolls back and accepts the other's offer, the **impolite** side ignores the colliding offer. Polite = the side with the numerically smaller participant id (`p_2` is polite towards `p_10`; compare the number after `p_`, never the strings, because `"p_10" < "p_9"` as text). The stage is always polite and never sends video.
- **Who creates a connection:** a speaker with its camera on creates one connection to every other speaker in `participants` and adds its video track (so negotiation starts by itself). A speaker whose camera is off creates nothing; it answers offers that arrive, with a receive-only video line. The stage creates one receive-only connection to every participant id in `cameras` and never adds a track. A connection is kept only while it is useful: my camera is on, or the other person's camera is on (is in `cameras`), or it is the stage's. Otherwise it is closed.
- **STUN** `stun:stun.l.google.com:19302` by default. **TURN** is optional and comes only from `NEXT_PUBLIC_TURN_URL`, `NEXT_PUBLIC_TURN_USERNAME`, `NEXT_PUBLIC_TURN_CREDENTIAL` (empty by default, never a real secret in git). Without TURN, two devices on different networks behind strict NATs may not connect; same Wi-Fi always does.
- A camera problem (blocked, missing, busy, limit, connection failed) is a **state**, never an exception shown as a blocking error: the microphone, captions and translation behave exactly as before.

**The contract** (T-50 and T-51 are written against exactly this; the first of T-49 or T-50 to merge adds the file `frontend/lib/rtc/contract.ts` with this text, the other copies it byte for byte and takes `origin/main`'s version if git reports an add/add conflict. Changing it later needs one PR that updates all three task sections):

```ts
// frontend/lib/rtc/contract.ts
// The only interface between the camera engine (T-49), the room tiles (T-50) and the stage (T-51).
// Change it only in one PR that also updates the three task sections in docs/PLAN.md.

/** What the camera button shows. */
export type CameraStatus =
  | "off" //          not started, or stopped by the person
  | "starting" //     getUserMedia is pending (the browser permission prompt may be open)
  | "on" //           local video is live and announced to the room
  | "denied" //       permission blocked (NotAllowedError, SecurityError)
  | "unavailable" //  no camera, no mediaDevices, or an insecure page (NotFoundError, OverconstrainedError, http on a phone)
  | "busy" //         another app holds the camera (NotReadableError, AbortError)
  | "limit"; //       the room already has the maximum number of cameras (server error camera_limit)

export type CameraErrorKind = "denied" | "no_camera" | "insecure_context" | "busy" | "limit" | "unknown";
/** `message` is one English sentence for logs and tests; the UI writes its own wording. */
export type CameraError = { kind: CameraErrorKind; message: string };
export type PeerState = "connecting" | "connected" | "reconnecting" | "failed";

/** Messages the camera engine sends to the room socket (wire format, snake_case). */
export type CameraClientMessage =
  | { type: "camera"; on: boolean }
  | { type: "rtc_offer" | "rtc_answer"; to: string; sdp: string }
  | { type: "rtc_ice"; to: string; candidate: RTCIceCandidateInit };

/** Messages the room socket hands to the camera engine. `camera` state arrives as `CameraChannel.cameras`. */
export type RtcServerEvent =
  | { type: "rtc_offer" | "rtc_answer"; from: string; sdp: string }
  | { type: "rtc_ice"; from: string; candidate: RTCIceCandidateInit }
  | { type: "rtc_close"; participant_id: string }
  /** The server refused your camera because the room already has the maximum number on (error camera_limit). */
  | { type: "camera_limit" };

/** The socket side of the camera: `RoomApi.camera` (speakers) and the stage viewer's `camera`. */
export type CameraChannel = {
  /** Participant ids whose camera is on (yourself included), oldest first: the server's view. */
  cameras: readonly string[];
  /** False when the socket is not open. Never throws. */
  send(message: CameraClientMessage): boolean;
  /** Called for every rtc_* event, in arrival order. Returns the unsubscribe function. */
  subscribe(listener: (event: RtcServerEvent) => void): () => void;
};

export type CameraRoomInput = {
  selfId: string | null;
  status: "connecting" | "open" | "closed";
  participants: readonly { participant_id: string; name: string; language: string }[];
  /** The meeting ended: the engine closes everything. */
  ended: boolean;
  camera: CameraChannel;
};

/** One line per remote person, for `window.__cameraDebug()` and docs/CAMERA-CHECK.md. */
export type PeerDebug = {
  peerId: string;
  state: PeerState;
  iceConnectionState: string;
  /** Type of the selected candidate pair: relay means TURN carries the video. */
  candidateType: "host" | "srflx" | "prflx" | "relay" | null;
  rttMs: number | null;
  frameWidth: number | null;
  frameHeight: number | null;
  framesPerSecond: number | null;
  packetsLost: number | null;
  bitrateKbps: number | null;
};

export type CameraMesh = {
  status: CameraStatus;
  error: CameraError | null;
  /** Your own camera, video only. Not null exactly when status is "on". Show it mirrored. */
  localStream: MediaStream | null;
  /** Remote video by participant id. An entry exists only once a video track has arrived. */
  remoteStreams: ReadonlyMap<string, MediaStream>;
  /** One entry per remote person the mesh is connected or connecting to. */
  peerStates: ReadonlyMap<string, PeerState>;
  /** Everyone whose camera is on (yourself included), oldest first. Drives placeholder tiles. */
  camerasOn: readonly string[];
  /** False on an insecure page or in a browser without getUserMedia. */
  supported: boolean;
  /** The room is at its camera limit and yours is off. */
  roomFull: boolean;
  start(): Promise<void>;
  stop(): void;
  /** start() when off or in an error state, stop() when on, nothing while "starting". */
  toggle(): Promise<void>;
  /** Same as start(); named for the "Try again" buttons after denied, busy and unavailable. */
  retry(): Promise<void>;
  /** Tear down and rebuild the connection to one remote person (a tile's "Reconnect"). */
  reconnectPeer(participantId: string): void;
  /** Connection statistics for every peer (webrtc getStats, summarised). */
  debug(): Promise<PeerDebug[]>;
};

export type CameraMeshOptions = {
  /** false: do nothing at all (no socket subscription, no timers). Default true. */
  enabled?: boolean;
};

/** The room's camera hook. T-49 implements it (`useCameraMesh`), T-50 adds a fake (`useFakeCameraMesh`). */
export type UseCameraMesh = (room: CameraRoomInput, options?: CameraMeshOptions) => CameraMesh;

/** What the projector stage needs: it only receives. */
export type StageCameraMesh = Pick<CameraMesh, "remoteStreams" | "peerStates" | "camerasOn" | "debug">;
export type StageCameraInput = Omit<CameraRoomInput, "status"> & {
  status: "connecting" | "open" | "reconnecting" | "closed";
};
export type UseStageCameraMesh = (viewer: StageCameraInput, options?: CameraMeshOptions) => StageCameraMesh;
```

**Wire protocol** (add every row to `docs/DESIGN.md` section 6 in both tables, with the same wording as here):

| Direction | `type` | Fields | Who may send / receive, and what the server does |
| --- | --- | --- | --- |
| client to server | `camera` | `on: bool` (strict boolean: `"true"` and `1` are `bad_message`) | Speakers only. Sets "my camera is on/off". `on: true` when already on, or `on: false` when already off, changes nothing and relays nothing. `on: true` while `MAX_CAMERAS` cameras are already on: the sender gets `error` `camera_limit` and nothing is relayed or stored. Otherwise the change is stored on the participant and relayed as `camera`. |
| client to server | `rtc_offer`, `rtc_answer` | `to: str` (1 to 40 chars), `sdp: str` (1 to 16384 chars) | Speakers and the stage. Relayed to exactly one participant. |
| client to server | `rtc_ice` | `to: str` (1 to 40 chars), `candidate: object` (the `RTCIceCandidateInit` the browser produced; its JSON must be at most 4096 bytes) | Speakers and the stage. Relayed to exactly one participant. End-of-candidates is not sent. |
| server to client | `camera` | `participant_id: str`, `on: bool` | Every speaker except the sender, and the stage. Never an audience phone. A speaker or the stage that joins later gets one `camera` per camera that is already on, oldest first, right after `participants`. |
| server to client | `rtc_offer`, `rtc_answer` | `from: str` (the sender's participant id), `sdp: str` | Only the participant named in `to`. |
| server to client | `rtc_ice` | `from: str`, `candidate: object` | Only the participant named in `to`. |
| server to client | `rtc_close` | `participant_id: str` | Every speaker and the stage still in the room, when a speaker or the stage leaves or disconnects. Tells them to close the connection with that id (the stage is not in `participants`, so this is the only way speakers learn it went away). |

Rules the server enforces (each has a test below):
- `rtc_*` with `to` unknown, equal to the sender, or an audience phone is **dropped silently** (no error, nothing sent). An `rtc_*` or `camera` from an audience phone is `bad_message`. The stage may send `rtc_*` but a `camera` from the stage is `bad_message`.
- More than `RTC_PER_SECOND = 60` `rtc_*` messages in one second from one connection: the extra ones are dropped silently (a healthy start of a few connections sends a few dozen, so the limit never touches a normal call; measure it in Step 16 and report the highest burst you saw). `camera` messages are not rate limited: each is a cheap idempotent state change and only real changes are relayed.
- After `end_meeting` nothing is relayed and no error is sent for `camera` and `rtc_*`.
- A participant that leaves, whether by `leave`, a closed socket or a failed send, loses its camera slot at once and the room hears `camera` `on: false` (if it was on) and `rtc_close`.
- `camera_limit` is added to `ErrorCode`, to the error table in DESIGN.md section 6, and to `frontend/lib/errorMessages.ts` ("The room already has 4 cameras on. Ask someone to turn theirs off first.").
- New backend setting `MAX_CAMERAS` (default `4`, minimum 1) in `backend/app/config.py`, in the `.env.example` at the repository root, and in the DESIGN.md section 10 table.

**Files:**
- Create (backend): `backend/app/camera.py` (the relay logic, so `main.py` only calls it), `backend/tests/test_camera_protocol.py`, `backend/tests/test_camera_signaling.py`, `backend/tests/test_camera_limiter.py`.
- Modify (backend): `backend/app/protocol.py` (new models, `ErrorCode.CAMERA_LIMIT`, `to_json` serialises aliases), `backend/app/rooms.py` (`Participant.camera_on`, `Participant.camera_on_at`), `backend/app/main.py` (route the new messages, snapshot after join, `rtc_close` and camera cleanup on leave), `backend/app/config.py` (`max_cameras`), `.env.example`.
- Create (frontend): `frontend/lib/rtc/contract.ts` (as above), `frontend/lib/rtc/participantOrder.ts`, `frontend/lib/rtc/iceServers.ts`, `frontend/lib/rtc/camera.ts` (open and stop the camera, classify errors), `frontend/lib/rtc/routing.ts` (which server message goes to the reducer and which to the camera engine), `frontend/lib/rtc/peerLink.ts` (one connection, perfect negotiation, ICE queue and restart), `frontend/lib/rtc/mesh.ts` (`createCameraMesh`: all connections of one person, no React), `frontend/lib/rtc/useCameraMesh.ts` and `frontend/lib/rtc/useStageCameraMesh.ts` (thin React hooks), `frontend/lib/rtc/testing/fakeRtc.ts` (a fake `RTCPeerConnection` and fake `MediaStream` for tests only), and the tests `participantOrder.test.ts`, `iceServers.test.ts`, `camera.test.ts`, `routing.test.ts`, `peerLink.test.ts`, `mesh.test.ts`, `noRtcOutsideRooms.test.ts` in the same folder.
- Modify (frontend): `frontend/lib/protocol.ts` (types, `FIELD_CHECKS`, builders), `frontend/lib/roomState.ts` (`cameras`), `frontend/lib/useRoomSocket.ts` (`RoomApi.camera`), `frontend/lib/viewerState.ts` and `frontend/lib/useViewerSocket.ts` (`selfId`, `cameras`, and for `role: "stage"` only a camera channel), `frontend/lib/useDemoRoom.ts` (inert channel), `frontend/lib/errorMessages.ts`, `frontend/lib/config.ts` (the three TURN variables, read as literal `process.env.NEXT_PUBLIC_...` accesses), `frontend/.env.local.example`, and the tests `protocol.test.ts`, `roomState.test.ts`, `viewerState.test.ts`, `errorMessages.test.ts`.
- Modify (docs): `docs/DESIGN.md` (section 3 non-goal, section 6 both tables plus error table, section 10 both variable tables, section 13 row), `AGENTS.md` section 6 and `docs/PLAN.md` "Global constraints" and the Phase 6 "Keep the stack" bullet (each says "no WebRTC"; change each to "no WebRTC audio and no media server: camera video between speakers is peer-to-peer (T-49)").
- Do **not** touch: `frontend/lib/useHandsFreeMic.ts`, `frontend/lib/useRecorder.ts`, anything in `frontend/components/` (that is T-50 and T-51), `frontend/app/*.css`.

**Read these files before writing anything:** `backend/app/main.py` (`websocket_loop`, `_handle_join`, `_leave_room`, `_relay_speaking`, `_SpeakingRelay`: copy their style), `backend/app/protocol.py`, `backend/app/rooms.py` (`Room.broadcast`, `participant_infos`, `add_participant`), `backend/app/audience.py` (how a per-sender rate limit looks), `backend/tests/test_ws_speaking.py` and `backend/tests/test_viewers.py` (how WebSocket tests are written here), `frontend/lib/protocol.ts` (`FIELD_CHECKS`), `frontend/lib/roomState.ts` (`roomReducer`, `keepPresent`), `frontend/lib/useRoomSocket.ts`, `frontend/lib/useViewerSocket.ts`, `frontend/lib/viewerState.ts`, `frontend/lib/useHandsFreeMic.ts` (to understand what must not break), `docs/DESIGN.md` sections 4, 6 and 10.

### Backend steps

- [ ] **Step 1: Branch and baseline.** Claim T-49 (AGENTS.md section 2), branch `task/T-49-camera-engine`. Run `cd backend && python -m pytest -q && ruff check .` and `cd ../frontend && npm run lint && npm test && npm run build` on a clean `main` and keep the pass counts: they are your "before" numbers for the PR.
- [ ] **Step 2: Update the "no WebRTC" lines** in `AGENTS.md` section 6, `docs/PLAN.md` (Global constraints, Phase 6 "Keep the stack"), `docs/DESIGN.md` section 3 and section 13 (add a row "Camera between people: WebRTC mesh, video only; chosen for the demo, audio stays out"). This task is the project lead's explicit approval of WebRTC video; without these edits the next agent reads the old rule and refuses.
- [ ] **Step 3: Write the failing protocol tests** (`backend/tests/test_camera_protocol.py`, names in "Required tests"). Run them: they must fail because the models do not exist.
- [ ] **Step 4: Implement the models** in `protocol.py`: `CameraMessage`, `RtcOfferMessage`, `RtcAnswerMessage`, `RtcIceMessage` (client side, added to the `ClientMessage` union), `CameraStatusMessage`, `RtcOfferRelay`, `RtcAnswerRelay`, `RtcIceRelay`, `RtcCloseMessage` (server side), `ErrorCode.CAMERA_LIMIT = "camera_limit"`, constants `MAX_SDP_CHARS = 16_384`, `MAX_CANDIDATE_BYTES = 4_096`. `from` is a Python keyword: name the field `from_id` with `Field(serialization_alias="from")` and change `to_json` to `message.model_dump(mode="json", by_alias=True)` (no other model has an alias, so nothing else changes). Tests green.
- [ ] **Step 5: Add `Participant.camera_on: bool = False` and `camera_on_at: float = 0.0`** (monotonic time of the last switch on) in `rooms.py`, and `max_cameras: int = 4` (with `ge=1`) in `config.py`.
- [ ] **Step 6: Write the failing limiter and signaling tests** (`test_camera_limiter.py`, `test_camera_signaling.py`). They fail first; keep that output.
- [ ] **Step 7: Implement `backend/app/camera.py`:** `RtcLimiter` (sliding one-second window, injectable clock, `allow() -> bool`), `camera_count(room)`, `handle_camera(room, me, on, max_cameras) -> dict | None` (returns an error dict for `camera_limit`), `relay_rtc(room, me, msg, limiter)`, `send_camera_snapshot(room, newcomer)`, `announce_departure(room, participant)`. Audience phones (`viewer and not stage`) are excluded everywhere with a helper `rtc_capable(p)`. A failed `send` to one recipient must not stop the others (copy `Room.broadcast`).
- [ ] **Step 8: Wire it into `main.py`:** an `RtcLimiter` per connection next to `speaking` and `asks`; branches for the new messages placed after the existing viewer check and with the viewer rules above; `send_camera_snapshot` right after `_announce_after_join` inside the `try` of `_handle_join` (so the existing "undo the join on failure" path covers it); `announce_departure` inside `_leave_room` before `remove_participant` is finalised (the departing person must not receive its own `rtc_close`). Run the whole backend suite and `ruff check .`.
- [ ] **Step 9: Backend manual check** (acceptance A-1 to A-4): start the backend and use the two-line Python script in "Acceptance criteria" to open three sockets and watch the messages. Paste the transcript into the PR.

### Frontend steps

- [ ] **Step 10: Write the failing tests for the pure modules first:** `participantOrder.test.ts`, `iceServers.test.ts`, `camera.test.ts`, the `protocol.test.ts` additions, the `roomState.test.ts` and `viewerState.test.ts` additions. Run: red. Then implement `participantOrder.ts`, `iceServers.ts`, `camera.ts`, the protocol types and builders (`buildCameraMessage(on)`, `buildRtcMessage(message)`, guards in `FIELD_CHECKS` for `camera`, `rtc_offer`, `rtc_answer`, `rtc_ice`, `rtc_close`), the reducer changes. Green.
  - `participantOrder.ts`: `participantNumber(id): number | null` (digits after `p_`), `compareParticipantIds(a, b): number` (numeric, then plain string compare when a number is missing), `isPolite(selfId, remoteId): boolean` (self is smaller).
  - `iceServers.ts`: `buildIceServers({ turnUrl, turnUsername, turnCredential }): RTCIceServer[]`: always the STUN entry; the TURN entry only when all three values are non-empty after trimming; `turnUrl` may hold several comma-separated urls (`turn:`, `turns:`); never logs or returns the credential anywhere but in that entry.
  - `camera.ts`: `openCamera(deps?): Promise<{ stream: MediaStream } | { error: CameraError }>`, `stopStream(stream)`, `classifyCameraError(err: unknown, secureContext: boolean): CameraError`, `cameraSupported(): boolean`. Constraints: `{ audio: false, video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } }`. Insecure page (`!window.isSecureContext` or no `navigator.mediaDevices`): return `insecure_context` without calling the browser. The returned stream must contain no audio track (stop and remove one if a browser sends it anyway).
  - Reducers: `RoomState.cameras: string[]` and `ViewerState.cameras: string[]` plus `ViewerState.selfId: string | null`. `camera` adds (no duplicate, order kept) or removes; `participants` messages drop ids that are not in the list (for the viewer state: the stage keeps ids it has been told about by `camera`, so prune only when a `participants` list arrives and the id is not in it and is not the stage's own id; speakers' own id counts as present); `joined` resets to `[]` (the snapshot follows); `status` other than `open` and `meeting_ended` clear it; `rtc_*` and `rtc_close` never change state.
- [ ] **Step 11: Write the failing `peerLink.test.ts` and `mesh.test.ts`** against `testing/fakeRtc.ts` (the fake records every call, lets the test trigger `negotiationneeded`, `icecandidate`, `track`, `iceconnectionstatechange`, `connectionstatechange`, and supports `setLocalDescription()` with no argument, rollback, `restartIce`, `getTransceivers`, `getSenders`, `getStats`). Red first.
- [ ] **Step 12: Implement `peerLink.ts`** (class `PeerLink`, constructed with `{ selfId, remoteId, polite, iceServers, createPeerConnection, send, onRemoteStream, onState, now, setTimer, clearTimer }`). It owns exactly one `RTCPeerConnection` and implements, in this order of care:
  1. perfect negotiation: `makingOffer` and `ignoreOffer` flags, `onnegotiationneeded` creates the offer with `setLocalDescription()` (no argument) and sends `rtc_offer`; an incoming offer while `makingOffer` or `signalingState !== "stable"` is a collision: impolite ignores it, polite accepts it (the browser rolls back implicitly); an incoming answer is applied only in `have-local-offer`;
  2. ICE candidates that arrive before the remote description is set are queued and added in arrival order right after it; candidates that belong to an ignored offer are dropped without an error; an `addIceCandidate` failure is logged once, never thrown;
  3. `onicecandidate` sends `rtc_ice` with `candidate.toJSON()`; a `null` candidate sends nothing;
  4. `ontrack`: keeps one `MediaStream` per peer (use `event.streams[0]`, or build one stream and add the track), reports it through `onRemoteStream`, and reports `null` when the video track ends or is removed;
  5. `setLocalStream(stream | null)`: with a stream, `addTrack` for the video track (once; a second call with the same stream changes nothing) and apply `sender.setParameters` with `maxBitrate` by connection count (2.5 Mbps for 1 link, 2 for 2, 1.2 for 3, 0.9 for 4; `lib/rtc/cameraQuality.ts`) and `degradationPreference` `"maintain-framerate"` (ignore a browser that refuses); with `null`, `replaceTrack(null)` on the sender and set the transceiver direction to `recvonly` so the line stays negotiable; neither stops the camera tracks (the mesh owns them);
  6. state mapping to `PeerState`: `connecting` until `connectionState === "connected"`, `connected`, `reconnecting` after `disconnected` (wait 4 s before acting, cancel if it recovers) or while ICE restarts, `failed` when restarts are exhausted;
  7. recovery: on `failed` (or `disconnected` for 4 s) call `pc.restartIce()`, with waits of 1 s, 2 s, 4 s between attempts; after 3 attempts the state is `failed` and stays so until `retry()`; `retry()` resets the counter and tries again; a successful connection resets the counter;
  8. `close()`: removes every handler (`pc.ontrack = null` and so on), clears timers, stops nothing it does not own, closes the connection, never throws, and after it nothing is sent and no state is reported.
- [ ] **Step 13: Implement `mesh.ts`** (`createCameraMesh(options)` returning `{ setLocalStream, setRoster, handleEvent, reconnectPeer, debug, close, getSnapshot, subscribe }`; options include `role: "speaker" | "stage"`, `selfId`, `send`, `iceServers`, factories for the peer connection and timers for tests). Rules:
  1. **Roster input:** `setRoster({ participantIds, camerasOn })` is called on every change of the participants list or of `cameras`. Speaker role: with a local stream, ensure one `PeerLink` per other id in `participantIds` (never to itself); without a local stream, ensure no link is created by us, but keep links that already exist for ids in `camerasOn`. Stage role: ensure one receive-only `PeerLink` per id in `camerasOn` (excluding itself) that offers a receive-only video line (`addTransceiver("video", { direction: "recvonly" })`), and close links whose id left `camerasOn`.
  2. **Closing:** close and forget a link when the id is no longer in `participantIds` (speakers) or `camerasOn` (stage), when `rtc_close` names it, or when it is no longer useful (my camera is off and its camera is not in `camerasOn`, and it is not a stage connection). Closing also removes its entry from `remoteStreams` and `peerStates`.
  3. **Incoming events:** `rtc_offer` from an id with no link: a speaker with its camera on, or a speaker whose roster contains the id, creates the link (polite by `isPolite`) and applies the offer; an offer from an unknown id when this speaker has no camera and the id is not in the roster is ignored; the stage ignores every offer. `rtc_answer` and `rtc_ice` for an unknown id are dropped. An event for a closed link is dropped.
  4. **The camera:** `setLocalStream(stream)` hands the stream to every link (a link created later gets it at creation); `setLocalStream(null)` removes it from every link and then runs rule 2.
  5. **Reset:** when `selfId` changes (a reconnect gives a new id) or `close()` is called or `ended` becomes true, every link is closed first. A new mesh is created for the new id by the hook.
  6. **Snapshots:** `getSnapshot()` returns `{ remoteStreams, peerStates }` where each `Map` keeps the **same object** until an entry is added, removed or replaced (React must not re-render on every stats tick: this is tested). `subscribe(fn)` calls `fn` after each real change.
  7. **Audio guard:** if a remote or local stream ever contains an audio track the mesh stops that track and does not forward it.
  8. `debug()` reads `getStats()` per link and summarises it as `PeerDebug[]` (selected candidate pair type from `candidate-pair` with `nominated` and `state === "succeeded"`, `currentRoundTripTime * 1000`, inbound-rtp `frameWidth`, `frameHeight`, `framesPerSecond`, `packetsLost`, and bitrate from `bytesReceived` deltas between two calls, `null` on the first call).
- [ ] **Step 14: Implement the hooks and the sockets.**
  - `lib/rtc/routing.ts` (pure, tested in `routing.test.ts`): `routeServerMessage(msg: ServerMessage): { state?: ServerMessage; event?: RtcServerEvent }`. `rtc_offer`, `rtc_answer`, `rtc_ice` and `rtc_close` become an `event` only (never reach a reducer); an `error` with `code: "camera_limit"` becomes the event `{ type: "camera_limit" }` only (no `error` in state, so no red banner: a full room is not a failure of the room); `camera` and everything else become `state` only.
  - `useRoomSocket.ts`: `RoomApi` gains `camera: CameraChannel`. `cameras` comes from the reducer state, `send` wraps the existing `send(payload)` helper, `subscribe` keeps a `Set` of listeners in a ref; `ws.onmessage` calls `routeServerMessage` and dispatches the `state` part and calls the listeners with the `event` part.
  - `useCameraMesh.ts` (`UseCameraMesh`): creates the mesh in an effect keyed on `selfId` and `enabled`; pushes the roster on every change of `participants` and `camera.cameras`; subscribes to `camera.subscribe` and removes the subscription in the cleanup; React state comes from `useSyncExternalStore` on `mesh.subscribe`, so a stream change re-renders once. `start()`: `openCamera()`; on success **first** `camera.send({ type: "camera", on: true })`, **then, in the same tick,** `mesh.setLocalStream(stream)` (peers must hear "camera on" before the first offer reaches them; the server keeps the order of one socket); a `camera_limit` event while the status is `on` or `starting` stops the stream, hands `null` to the mesh and sets status `limit` and `roomFull`. `stop()` stops every track, hands `null` to the mesh and sends `camera` `on: false`. When the room socket reconnects (`selfId` changes) and the camera was on, it sends `camera on: true` again right after the new `joined` and re-attaches the same stream to the new mesh. When the socket closes the stream is kept (the person did not turn the camera off) and every peer shows `reconnecting`. When `ended` becomes true it behaves like `stop()` without sending. The unmount cleanup stops the tracks (the camera light must go out).
  - `useStageCameraMesh.ts` (`UseStageCameraMesh`): the same without a local camera, role `"stage"`.
  - `useViewerSocket.ts`: add `selfId` to the state, `camera: CameraChannel` to `ViewerApi`, built the same way (through `routeServerMessage`), but `send` returns `false` and `subscribe` is a no-op for `role: "viewer"` (audience phones): the code path does not exist for them. `useDemoRoom.ts` gets an inert `camera` (`cameras: []`, `send` returns `false`).
  - `window.__cameraDebug`: when the page URL has `?camdebug=1`, the hook sets `window.__cameraDebug = () => mesh.debug()` and removes it on cleanup.
- [ ] **Step 15: Docs.** Complete `docs/DESIGN.md` section 6 (both tables, the `camera_limit` row, the Viewers paragraph: "viewers never send or receive camera messages; the stage is an exception for rtc only"), section 10 (`MAX_CAMERAS`, the three TURN variables), and `frontend/.env.local.example` with the three TURN variables **empty** and one comment line saying what they are and "never commit real values".
- [ ] **Step 16: Real two-browser run** (acceptance F-1 to F-9). There is no UI yet, so use a throwaway test page that is **not committed**: a local file `frontend/app/camtest/page.tsx` (add it to your own `.git/info/exclude`) that renders two `<video>` elements from `useCameraMesh` and three buttons. Run two Chrome windows with fake cameras (instruction 6 above), take the screenshots and the short recording, then delete the page. Checks that need the UI belong to T-50.
- [ ] **Step 17: Regression list, then the PR** (see "Regression checks" and "Required evidence").

**Required tests** (every line is a named test; the names are what the reviewer greps for):

Backend, `test_camera_protocol.py`:
- `test_camera_message_parses` / `test_camera_on_must_be_a_real_boolean` (`"true"`, `1`, `null` rejected)
- `test_rtc_offer_and_answer_parse_with_to_and_sdp`
- `test_rtc_message_needs_to` / `test_rtc_to_longer_than_40_is_rejected`
- `test_sdp_empty_is_rejected` / `test_sdp_over_16384_is_rejected` / `test_sdp_of_exactly_16384_is_accepted`
- `test_ice_candidate_must_be_an_object` / `test_ice_candidate_over_4096_bytes_is_rejected`
- `test_relay_models_serialise_the_from_key` (the JSON has `from`, not `from_id`) and `test_to_json_keeps_other_models_unchanged`
- `test_camera_limit_is_an_error_code`

Backend, `test_camera_limiter.py`: `test_allows_up_to_the_limit_in_one_second`, `test_refuses_the_next_one`, `test_window_slides_after_a_second` (fake clock), `test_limit_is_per_limiter_not_global`.

Backend, `test_camera_signaling.py` (WebSocket tests in the style of `test_ws_speaking.py`; to prove "nothing was sent", send a harmless sentinel such as `speaking` afterwards and assert the next received message is the sentinel):
- `test_camera_on_is_relayed_to_speakers_and_the_stage_but_not_to_the_sender_or_a_phone`
- `test_camera_on_twice_is_relayed_once` / `test_camera_off_when_already_off_is_silent` / `test_camera_off_is_relayed`
- `test_fifth_camera_gets_camera_limit_and_is_not_relayed` (use `MAX_PARTICIPANTS=6`, five speakers) / `test_camera_slot_is_free_again_after_someone_turns_theirs_off` / `test_max_cameras_setting_is_respected` (setting 2)
- `test_camera_before_join_is_not_joined_error`
- `test_offer_is_relayed_only_to_the_target_with_from` / `test_answer_is_relayed_only_to_the_target` / `test_ice_is_relayed_only_to_the_target` / `test_sdp_and_candidate_arrive_unchanged`
- `test_rtc_to_unknown_id_is_dropped_silently` / `test_rtc_to_self_is_dropped_silently` / `test_rtc_to_an_audience_phone_is_dropped_and_the_phone_gets_nothing`
- `test_audience_phone_cannot_send_camera_or_rtc` (each of the four types: `bad_message`, nothing relayed)
- `test_stage_cannot_send_camera` / `test_stage_can_send_offer_to_a_speaker_and_the_speaker_can_answer_it`
- `test_oversized_sdp_is_bad_message_and_not_relayed`
- `test_rtc_rate_limit_drops_the_extra_messages` (monkeypatch `RTC_PER_SECOND` to 3, send 5, the target receives exactly 3 and then the sentinel)
- `test_late_speaker_gets_camera_snapshot_in_turn_on_order_after_participants` / `test_late_stage_gets_the_snapshot` / `test_audience_phone_gets_no_snapshot`
- `test_leave_clears_the_camera_and_sends_rtc_close` / `test_abrupt_disconnect_clears_the_camera_and_sends_rtc_close` / `test_leaving_frees_the_camera_slot`
- `test_stage_leaving_sends_rtc_close_to_the_speakers`
- `test_after_end_meeting_camera_and_rtc_are_not_relayed_and_give_no_error`
- `test_rejoin_after_a_drop_gets_a_new_id_and_the_old_camera_is_gone`
- `test_one_broken_recipient_does_not_stop_the_relay_to_others`
- `test_utterances_still_work_while_cameras_are_on` (a camera-on room still translates: regression)

Frontend (`vitest`, `environment: "node"`, files must match `lib/**/*.test.ts`):
- `participantOrder.test.ts`: `p_2` is polite towards `p_10`; `p_10` is not polite towards `p_2`; exactly one of two ids is polite; ids without a number fall back to string order; equal ids are not polite.
- `iceServers.test.ts`: STUN only by default; TURN added when all three set; one or two of three set means no TURN entry; several urls split on commas and trimmed; `turns:` accepted; whitespace-only values count as empty.
- `camera.test.ts`: `NotAllowedError` and `SecurityError` map to `denied`; `NotFoundError` and `OverconstrainedError` to `no_camera`; `NotReadableError` and `AbortError` to `busy`; anything else to `unknown`; insecure page returns `insecure_context` and never calls `getUserMedia`; the request is `audio: false` with `facingMode: "user"`; a stream with an audio track gets that track stopped and removed; `stopStream` stops every track once.
- `routing.test.ts`: `rtc_offer`, `rtc_answer`, `rtc_ice`, `rtc_close` produce only an event; `camera` produces only state; an `error` with `camera_limit` produces only the `camera_limit` event and no state; any other `error` still goes to state unchanged; unrelated messages (`translation`, `speaking`, `participants`) are passed to state untouched.
- `protocol.test.ts`: `parseServerMessage` accepts valid `camera`, `rtc_offer`, `rtc_answer`, `rtc_ice`, `rtc_close` and rejects each when a field is missing or has the wrong type (`on: "true"`, `from: 3`, `candidate: "x"`); the builders produce exactly the wire JSON.
- `roomState.test.ts` and `viewerState.test.ts`: camera on, duplicate on, off, order stable, `participants` prunes a departed id, `joined` resets, a closed socket clears, `meeting_ended` clears, `rtc_*` leaves the state object identical (`toBe`), the audience-phone state never records cameras it was not sent.
- `peerLink.test.ts`: adding a track sends one offer; a received offer produces one answer; **glare**: both sides offer at once, the impolite side keeps its offer and ignores the other, the polite side accepts the other offer and ends in `stable` (run it with both roles); an answer in the wrong state is ignored; ICE queued before the remote description is applied in order afterwards; candidates after `close()` are ignored; `rtc_ice` is sent for local candidates and not for `null`; `track` event produces exactly one stream and removal reports `null`; `setLocalStream(null)` leaves the line receivable; bitrate parameters are set and a refusing browser does not throw; `disconnected` waits 4 s and recovers without a restart if the state returns to `connected`; `failed` restarts with 1 s, 2 s, 4 s waits (fake timers) and then reports `failed`; `retry()` starts over; `close()` clears every timer (`vi.getTimerCount()` is 0), removes the handlers and sends nothing afterwards.
- `mesh.test.ts`: camera on makes one link per other speaker, none to itself and none to ids not in the roster; camera off makes no link and answers an incoming offer with a receive-only line; either side may send the first offer and the glare rule settles a collision; a speaker leaving the roster closes its link and removes its stream; `rtc_close` closes the link; a changed `selfId` closes every link; `ended` closes every link; a link that is no longer useful is closed but one that still receives a camera is kept; the stage creates a receive-only link per id in `camerasOn`, adds no track, ignores every offer, and closes the link when the id leaves `camerasOn`; the `remoteStreams` and `peerStates` maps keep their identity (`toBe`) when nothing was added or removed and change identity when one entry changes; an audio track is dropped; `close()` leaves no timers and no subscriptions; `debug()` returns one entry per peer with the selected candidate type.
- `noRtcOutsideRooms.test.ts` (reads source files with `node:fs`): `components/ListenScreen.tsx`, `components/Reactions.tsx` and `lib/viewerState.ts` contain no import from `@/lib/rtc` and none of the words `getUserMedia`, `RTCPeerConnection`; `lib/useViewerSocket.ts` builds a camera channel whose `send` returns `false` for the viewer role; `lib/useHandsFreeMic.ts` does not contain the word `video`.

**Acceptance criteria** (each must be observed, not assumed; "How" says how):

Backend (all with `cd backend && uvicorn app.main:app --port 8000`, `MOCK_MODELS=1`):
- A-1. Three speakers and one stage joined: when speaker 1 sends `{"type":"camera","on":true}`, speaker 2 and the stage receive `{"type":"camera","participant_id":"p_1","on":true}` and speaker 1 receives nothing. How: a short script with the `websockets` package (it is a dependency of uvicorn[standard]; otherwise `starlette.testclient`) that prints every received frame per socket; paste its output.
- A-2. Speaker 1 sends `rtc_offer` with `to` = speaker 2: only speaker 2 receives it, with `from` = speaker 1; speaker 3 and the stage receive nothing. How: same script.
- A-3. Four cameras on, the fifth speaker's `camera on` returns `error` with `code: "camera_limit"` and nobody else sees a message; after one camera turns off the fifth succeeds. How: same script.
- A-4. A speaker who closes the browser tab without clicking anything frees its camera slot within one second and the others receive `rtc_close`. How: kill the socket in the script and print.
- A-5. `cd backend && python -m pytest -q && ruff check .` is green and the number of passing tests is higher than the "before" number by at least the number of tests listed above.

Frontend library:
- F-1. `cd frontend && npm run lint && npm test && npm run build` are green; the test count rose by the tests listed above.
- F-2. With the throwaway page and two Chrome windows (fake cameras), window B shows window A's video within 3 seconds of A turning the camera on, and A shows B's. How: screenshot of both windows; `window.__cameraDebug()` in each console (open the page with `?camdebug=1`) lists one peer with `state: "connected"`, a `candidateType` of `host` or `srflx`, and `frameWidth` greater than 0. Paste the printed array.
- F-3. A turns the camera off: B's video entry disappears within 1 second, A's camera light (the browser's tab camera indicator) goes out, and `window.__cameraDebug()` in A returns `[]`. How: screenshot of the tab strip without the red/recording dot, and the console output.
- F-4. A closes the tab: B's `__cameraDebug()` returns `[]` within 2 seconds and Chrome's `chrome://webrtc-internals` shows no leftover connection in B. How: screenshot of webrtc-internals.
- F-5. Reload A while its camera is on: after the reload and a second click on the page's start button, B shows the new video, and `chrome://webrtc-internals` in B shows exactly one connection to A (the old one is gone). How: screenshot.
- F-6. Both cameras on at the same moment (click both within 200 ms, ten attempts): all ten attempts end with both videos shown and no stuck "connecting". How: tick ten rows in the PR; a stuck one means the glare rule is wrong.
- F-7. Denied permission: in a Chrome window started without `--use-fake-ui-for-media-stream` click "Block" on the prompt. Status becomes `denied`, no exception reaches the console as an uncaught error, and a separate window that is in the room still hears the microphone sentence translated (speak a sentence with the mock backend; the caption arrives). How: console screenshot and caption screenshot.
- F-8. Fifth camera: with `MAX_CAMERAS=2` in `backend/.env` and three windows, the third window's `start()` ends in status `limit` and its camera light goes out again. How: screenshot of the status text on the throwaway page and the tab strip.
- F-9. The microphone is not affected: with the camera on, the hands-free mic starts, a spoken sentence (or the mock) reaches the other window as a caption, and `git diff --stat origin/main -- frontend/lib/useHandsFreeMic.ts` prints nothing.
- F-10. No audio crosses the connection: `chrome://webrtc-internals` shows only a video `inbound-rtp` and `outbound-rtp` per connection, no audio one. How: screenshot.
- F-11. Audience phones: open `/listen/<room>` in a third window; in DevTools, Network, WS, Messages, no `camera` or `rtc_*` frame ever appears, and Sources, Search for `RTCPeerConnection` over the loaded JS finds nothing. How: screenshots.
- F-12. Ten minutes with three windows and cameras on: no growth of connections in `chrome://webrtc-internals`, and the Chrome task manager (Shift+Esc) shows no window above 600 MB. How: two screenshots, start and end.

**Regression checks** (run them by hand and tick each in the PR; the camera must be on during at least the first three): captions and translation both ways with the mock backend; the hands-free microphone starts, listens, cuts a sentence and sends it; "who is talking" rings still move (T-42); read-aloud toggle still mutes (T-25); the stage page (`/room/<id>/stage`) still shows captions and the audience counter; an audience phone page (`/listen/<id>`) still reads captions and sends a reaction that floats up on the stage; keyboard shortcuts `Z`, `T`, `A`, `O`, `?`, Escape still work; End meeting still shows the recap; the ready screen microphone test still works; `/room/demo?demo=1` still runs without a backend.

**Required evidence in the PR (no evidence means not done).** Paste into the PR description, in this order, under these headings:
1. **E1 Backend output:** the real output of `cd backend && python -m pytest -q && ruff check .`, plus the "before" pass count from Step 1.
2. **E2 Frontend output:** the real output of `cd frontend && npm run lint && npm test && npm run build`, plus the "before" counts.
3. **E3 Wire transcript:** the printed frames of acceptance A-1 to A-4.
4. **E4 Two-browser proof:** two screenshots (one per window, each showing the other person's video and `__cameraDebug()` output in the console), plus a screen recording or GIF (at most 30 seconds, not committed to git) of two real Chrome windows: camera on in A, video appears in B, camera off, video disappears, reload.
5. **E5 Checklist:** every acceptance criterion with `observed` or `NOT VERIFIED: reason`, and the regression list ticked.
6. **E6 Decisions:** anything you did differently from this plan and why.
7. **E7 Review and watch lines (added later by other people, see below).**

A **reviewer who is not the author** must check out the PR branch, run backend and frontend, and personally reproduce at least acceptance A-3 and F-2 before approving; the reviewer writes `Reproduced: A-3, F-2 on <date>, <browser>` in the PR. The PR is not merged without that line. The **DONE row is pushed only after** the PR is merged **and** the author (the human, not the agent) personally watched two browsers exchange video with this branch and wrote `Watched by <name> on <date> on <browser/OS>` in the PR. No evidence, no DONE.

**Instructions for AI agents working on this task** (read this whole block before you touch any file; the human who handed you this task is not watching you, so these rules are the supervision):

1. **Read first, in this order:** `AGENTS.md` (all of it), this task section (all of it, including Acceptance criteria and Common mistakes), then the real code listed under "Read these files before writing anything" below. Do not write code from memory of how WebRTC or this repo "usually" looks: open the files and use the names that are really there.
2. **One step at a time, in order.** A checkbox is ticked only after you ran the command or did the action it names and saw the result. Never tick a step you skipped, never batch-tick at the end. Tests first for logic (red, then green); show the failing output once.
3. **No fakes in production code.** No stubbed functions, hard-coded "connected" states, `TODO` bodies, swallowed errors, `// @ts-ignore`, `any` to silence the type checker, `eslint-disable` or skipped tests. Fakes live only in test files and, for T-50, in the single dev-only fake behind the flag named in that task. If something is hard, implement it fully or say in the PR that you could not.
4. **Do not weaken the existing tests.** Never delete, skip, loosen or rewrite a test that passed before your change to make it pass. If an old test fails because your change is correct, explain in the PR why and update only the assertion that is now wrong.
5. **Run the full checks and paste the real output** into the PR (the last lines with the pass counts are enough, but they must be the real ones): `cd backend && python -m pytest -q && ruff check .` and `cd frontend && npm run lint && npm test && npm run build`. A summary like "all tests pass" without the output counts as no evidence.
6. **Use the app in a real browser for every acceptance check.** Start backend and frontend, open the pages, click through, take the screenshots. No camera hardware or no permission: Chrome has fake devices, so you can still test (macOS: `open -na "Google Chrome" --args --user-data-dir=/tmp/cam-a --use-fake-device-for-media-stream --use-fake-ui-for-media-stream http://localhost:3000`; use a different `--user-data-dir` per window; Git Bash on Windows: `"/c/Program Files/Google/Chrome/Application/chrome.exe" --user-data-dir=C:/tmp/cam-a --use-fake-device-for-media-stream --use-fake-ui-for-media-stream http://localhost:3000`). The fake device draws a moving test pattern; that is accepted for T-49 and T-50 evidence, a real webcam is required in T-51.
7. **If you are blocked** (no browser you can drive, no second device, a check fails and you cannot fix it), write `NOT VERIFIED: <acceptance number>, because <reason>` in the PR description and tell the human which checks they must still do. Never write "works" for something you did not see work. A PR with an honest `NOT VERIFIED` list is a good PR; a PR that claims success without proof is a failed task.
8. **If this plan disagrees with the code or with `docs/DESIGN.md`**, stop, decide which is right by reading the code, fix the document in the same PR, and say so in the PR. Do not silently follow either.
9. **Keep everything that works working.** Run the regression list of this task before you open the PR and paste the result as a checklist.
10. **Git:** follow `AGENTS.md` exactly (claim, branch `task/T-xx-short-name`, small commits with subject and body in English, merge `origin/main` into the branch, never rebase a pushed branch, never force-push, no `.env` files, no recordings or photos of people in git). Commit subjects start with the task ID.
11. **You never mark the task DONE.** Only the human pushes the DONE row, and only after the conditions in "Required evidence" are met. Your last message to the human lists: what you did, the PR link, every `NOT VERIFIED` item, and the checks the human must watch themselves.

*Task-specific warnings for agents:* do not add `video` to the microphone hook; do not create `frontend/app/camtest/` in the commit (check `git status` before every commit); do not use `any` for `RTCSessionDescriptionInit`; keep `frontend/lib/rtc/` free of React imports except in the two `use*.ts` files so the logic stays testable in the node test environment.

**Common mistakes** (each one has already ruined a WebRTC demo somewhere; check yourself against every line):
- **Glare:** both people turn the camera on at once and both send an offer; without the polite/impolite rule the call hangs in `have-local-offer` forever. Never decide "the larger id offers" and stop there: renegotiation (camera off then on) offers from both sides.
- **Comparing ids as strings:** `"p_10" < "p_9"`. Compare the numbers.
- **ICE candidates before the remote description:** `addIceCandidate` throws `InvalidStateError`. Queue and flush, and drop candidates that belong to an offer you ignored (they throw too, and that is not an error).
- **`setLocalDescription` with an old offer:** use the no-argument form so the browser builds the right description for the current state.
- **Not stopping the camera:** `pc.close()` does not stop `getUserMedia` tracks. Stop every track on camera off, on leave, on unmount and on `ended`, or the camera light stays on and the next `getUserMedia` fails with `NotReadableError`.
- **Leaking connections:** a connection that is only unreferenced still holds sockets and a thread. Close it, null its handlers, and clear its timers. React StrictMode runs effects twice in development: the mesh must survive create, destroy, create without leaving the first one open (test it).
- **A `MediaStream` in React state:** putting a new stream object into state on every event re-renders everything and restarts `<video>` playback. Keep the same object, replace map entries only on real change, and read volatile values (stats) outside React.
- **`getUserMedia` needs a secure origin:** `http://localhost` works, `http://192.168.x.x` does not on phones. Over the T-33 tunnel (https) it works. The error is `NotAllowedError` or a missing `navigator.mediaDevices`; do not report it as "permission denied".
- **Sending the track before the connection exists** or **adding the same track twice** (`InvalidAccessError`): add once per link, keep the sender.
- **Different networks without TURN:** STUN is not enough behind symmetric NATs and many mobile networks. Not a bug in your code; that is what the optional TURN variables are for (documented by T-51).
- **Reading `process.env[name]` with a variable:** Next.js only inlines literal `process.env.NEXT_PUBLIC_X`. The TURN values would be `undefined` in the browser.
- **Putting the TURN credential in git, in a log line or in an error message.**
- **Safari:** it needs `playsInline` and `muted` on video elements (T-50) and it may silently pause a second capture started in the same page; test iPhone Safari in T-51, but never assume a Chrome result holds there.
- **Sending WebRTC audio** (echo in the hall, and Whisper hears each voice twice). `audio: false` everywhere; the audio guard test exists for this.
- **Trusting the relay:** the server validates sizes, targets and roles; the client still guards every incoming message shape (`FIELD_CHECKS`) because a bad frame must never throw inside `onmessage`.
- **Unbounded `rtc_ice` flood** from a broken client or a mesh bug: the limiter is the safety net; if your own code trips it in a healthy call, your code sends too much.

**Out of scope:** any UI (tiles, buttons, shortcuts, styling: T-50); the stage page video and the projector layout (T-51); TURN server setup and the multi-device test report (T-51); WebRTC audio; screen sharing; recording; background blur; choosing between several cameras; simulcast or an SFU; reconnecting the room WebSocket automatically (T-20 owns that; this task only reacts to it).


### T-50: Meeting room camera UI

**Goal:** the room finally looks like a meeting. When people turn their cameras on, the 80 people watching a shared laptop or a projector clone see a clean grid of video tiles above the live captions: your own tile mirrored, everyone else's with a name and language label, a glow that follows whoever is talking, avatar tiles for people without a camera, a camera button in the control dock with honest states, and a keyboard shortcut. The captions keep their cinema look and are never covered. If the camera fails, is blocked or does not exist, the room works exactly as it does today. The bar is "looks like a funded product" (Google Meet, Zoom, Jitsi), not "it works".

**Depends on:** T-37, T-42 (both DONE). **Workstream:** D. **Parallel work:** T-50 and T-49 are claimed by different people at the same time. T-49 builds the engine behind the interface in "The contract" below; you build the UI against the same interface with a **fake** (canvas-generated video, no network, no backend change), so you never wait for T-49. When T-49 is merged, you switch one import (Step 14) and re-run your checks with real video. T-51 starts after both.

**What you can and cannot touch:** you own `frontend/components/**` for the room, `frontend/app/camera.css`, `frontend/lib/roomShortcuts.ts` and the fake. You do not touch the backend, `frontend/lib/protocol.ts`, `frontend/lib/roomState.ts`, `frontend/lib/useRoomSocket.ts`, `frontend/lib/useHandsFreeMic.ts` or anything T-49 creates under `frontend/lib/rtc/` except `fakeCameraMesh.ts`, `cameraProvider.ts` and (if T-49 is not merged yet) the byte-identical `contract.ts`.

**The contract** (identical in the T-49 section; the first of T-49 or T-50 to merge adds `frontend/lib/rtc/contract.ts` with this text, the other copies it byte for byte and takes `origin/main`'s version if git reports an add/add conflict):

```ts
// frontend/lib/rtc/contract.ts
// The only interface between the camera engine (T-49), the room tiles (T-50) and the stage (T-51).
// Change it only in one PR that also updates the three task sections in docs/PLAN.md.

/** What the camera button shows. */
export type CameraStatus =
  | "off" //          not started, or stopped by the person
  | "starting" //     getUserMedia is pending (the browser permission prompt may be open)
  | "on" //           local video is live and announced to the room
  | "denied" //       permission blocked (NotAllowedError, SecurityError)
  | "unavailable" //  no camera, no mediaDevices, or an insecure page (NotFoundError, OverconstrainedError, http on a phone)
  | "busy" //         another app holds the camera (NotReadableError, AbortError)
  | "limit"; //       the room already has the maximum number of cameras (server error camera_limit)

export type CameraErrorKind = "denied" | "no_camera" | "insecure_context" | "busy" | "limit" | "unknown";
/** `message` is one English sentence for logs and tests; the UI writes its own wording. */
export type CameraError = { kind: CameraErrorKind; message: string };
export type PeerState = "connecting" | "connected" | "reconnecting" | "failed";

/** Messages the camera engine sends to the room socket (wire format, snake_case). */
export type CameraClientMessage =
  | { type: "camera"; on: boolean }
  | { type: "rtc_offer" | "rtc_answer"; to: string; sdp: string }
  | { type: "rtc_ice"; to: string; candidate: RTCIceCandidateInit };

/** Messages the room socket hands to the camera engine. `camera` state arrives as `CameraChannel.cameras`. */
export type RtcServerEvent =
  | { type: "rtc_offer" | "rtc_answer"; from: string; sdp: string }
  | { type: "rtc_ice"; from: string; candidate: RTCIceCandidateInit }
  | { type: "rtc_close"; participant_id: string }
  /** The server refused your camera because the room already has the maximum number on (error camera_limit). */
  | { type: "camera_limit" };

/** The socket side of the camera: `RoomApi.camera` (speakers) and the stage viewer's `camera`. */
export type CameraChannel = {
  /** Participant ids whose camera is on (yourself included), oldest first: the server's view. */
  cameras: readonly string[];
  /** False when the socket is not open. Never throws. */
  send(message: CameraClientMessage): boolean;
  /** Called for every rtc_* event, in arrival order. Returns the unsubscribe function. */
  subscribe(listener: (event: RtcServerEvent) => void): () => void;
};

export type CameraRoomInput = {
  selfId: string | null;
  status: "connecting" | "open" | "closed";
  participants: readonly { participant_id: string; name: string; language: string }[];
  /** The meeting ended: the engine closes everything. */
  ended: boolean;
  camera: CameraChannel;
};

/** One line per remote person, for `window.__cameraDebug()` and docs/CAMERA-CHECK.md. */
export type PeerDebug = {
  peerId: string;
  state: PeerState;
  iceConnectionState: string;
  /** Type of the selected candidate pair: relay means TURN carries the video. */
  candidateType: "host" | "srflx" | "prflx" | "relay" | null;
  rttMs: number | null;
  frameWidth: number | null;
  frameHeight: number | null;
  framesPerSecond: number | null;
  packetsLost: number | null;
  bitrateKbps: number | null;
};

export type CameraMesh = {
  status: CameraStatus;
  error: CameraError | null;
  /** Your own camera, video only. Not null exactly when status is "on". Show it mirrored. */
  localStream: MediaStream | null;
  /** Remote video by participant id. An entry exists only once a video track has arrived. */
  remoteStreams: ReadonlyMap<string, MediaStream>;
  /** One entry per remote person the mesh is connected or connecting to. */
  peerStates: ReadonlyMap<string, PeerState>;
  /** Everyone whose camera is on (yourself included), oldest first. Drives placeholder tiles. */
  camerasOn: readonly string[];
  /** False on an insecure page or in a browser without getUserMedia. */
  supported: boolean;
  /** The room is at its camera limit and yours is off. */
  roomFull: boolean;
  start(): Promise<void>;
  stop(): void;
  /** start() when off or in an error state, stop() when on, nothing while "starting". */
  toggle(): Promise<void>;
  /** Same as start(); named for the "Try again" buttons after denied, busy and unavailable. */
  retry(): Promise<void>;
  /** Tear down and rebuild the connection to one remote person (a tile's "Reconnect"). */
  reconnectPeer(participantId: string): void;
  /** Connection statistics for every peer (webrtc getStats, summarised). */
  debug(): Promise<PeerDebug[]>;
};

export type CameraMeshOptions = {
  /** false: do nothing at all (no socket subscription, no timers). Default true. */
  enabled?: boolean;
};

/** The room's camera hook. T-49 implements it (`useCameraMesh`), T-50 adds a fake (`useFakeCameraMesh`). */
export type UseCameraMesh = (room: CameraRoomInput, options?: CameraMeshOptions) => CameraMesh;

/** What the projector stage needs: it only receives. */
export type StageCameraMesh = Pick<CameraMesh, "remoteStreams" | "peerStates" | "camerasOn" | "debug">;
export type StageCameraInput = Omit<CameraRoomInput, "status"> & {
  status: "connecting" | "open" | "reconnecting" | "closed";
};
export type UseStageCameraMesh = (viewer: StageCameraInput, options?: CameraMeshOptions) => StageCameraMesh;
```

**How the UI gets its data:** `CinemaRoom` in `frontend/components/RoomScreen.tsx` calls `const camera = useRoomCamera(...)` (from `frontend/lib/rtc/cameraProvider.ts`) once and passes `camera` down. Everything that depends on the camera is a pure function of `CameraMesh`, `room.participants`, `selfId` and the speaking set, so it is unit-tested without a browser. The provider is the **only** place that knows whether the real hook or the fake is used.

**Design decisions (fixed, do not reopen):**
- **Layout rule.** While nobody in the room has a camera on, the screen is exactly what it is today (people row of avatar rings, no tiles, no extra space; compare screenshots before and after). As soon as at least one camera is on (`camerasOn.length > 0`, yours included), the tile grid replaces the avatar row and shows **everyone in the room** (at most 6): people with a live video get a video tile, everyone else an avatar tile. When the last camera goes off, the avatar row comes back.
- **The captions are never covered.** The grid is part of the normal page flow between the top line and the caption stage, not an overlay. It has a height budget: at most `min(40vh, 22rem)` on screens 640 px and wider, at most `min(30vh, 14rem)` below 640 px. The caption stage takes the rest. The dock stays an overlay at the bottom as today; the caption area keeps the bottom padding it has now.
- **Tile order is stable.** You first, then everybody else in the order of `room.participants` (the server's join order). The speaker glow never reorders tiles.
- **Tile counts and grid shape** (`tileLayout(count, compact)` returns `{ columns, rows }` and `lastRowCentered`; `compact` is a width under 640 px):

  | tiles | wide (640 px and up) | compact (phone) |
  | --- | --- | --- |
  | 1 | 1 column, tile at most 640 px wide, centred | 1 column, full width |
  | 2 | 2 columns | 2 columns |
  | 3 | 3 columns | 2 columns, the third centred below |
  | 4 | 4 columns | 2 columns, 2 rows |
  | 5 | 3 columns, the last two centred | 3 columns, the last two centred |
  | 6 | 3 columns, 2 rows | 3 columns, 2 rows |

  Tiles are 16:9, `object-fit: cover`, 16 px radius on wide screens and 12 px on phones, 1 px hairline border, a dark neutral background (`#14161b` or the nearest design token; no green accent, no white), 8 px gap.
- **Self view** is mirrored with `transform: scaleX(-1)` on the `<video>` only; remote tiles are never mirrored; the label says "You". The mirror flips the picture, never the label.
- **Zen (focus) mode hides the tile grid** together with the top line and the people row, so only captions remain. While your own camera is on, the Focus-mode chip at the top right shows a small "Camera on" dot next to its text, so you never forget you are on camera. Leaving Zen brings the grid back without reconnecting anything (the streams live in the hook, not in the grid).
- **Active speaker:** a tile whose person is in the `useSpeakingIds` set (already computed in `CinemaRoom`) gets `data-speaking="true"`: a 3 px ring in that person's tint (`TINT_VAR[speakerTint(name, self)]`) plus a soft outer glow. No size change, no reorder. With `prefers-reduced-motion: reduce` the ring is static (no pulse, no transition).
- **No WebRTC audio, so tiles show no microphone icon.** The ring is the only "who is talking" signal on a tile.
- **Camera errors never block anything.** They appear as a small non-modal note above the dock (`role="status"`, `aria-live="polite"`) with one action; they do not use `ErrorBanner`, they do not disable the microphone, they do not stop captions.
- **Shortcut `V`** toggles the camera. It follows the rules PR #56 set in `frontend/lib/roomShortcuts.ts`: ignored when a field, button or link has focus, when a dialog is open (`modalOpen`), and with Ctrl, Cmd or Alt held. It is listed in the shortcuts dialog. It does nothing while the camera is `starting`.
- **Copy** (exact English, short, no jargon):
  - button labels: off "Turn camera on", starting "Starting camera", on "Turn camera off", denied "Camera blocked", unavailable "No camera", busy "Camera in use", limit "Camera limit reached";
  - notes: denied "Camera blocked. Allow it in the browser address bar, then try again." (action "Try again"); unavailable with `kind: "insecure_context"` "The camera needs a secure page (https). Open the invite link from the tunnel address." (no action); unavailable otherwise "No camera found on this device." (action "Try again"); busy "Another app is using your camera. Close it, then try again." (action "Try again"); limit "The room already has 4 cameras on. Ask someone to turn theirs off." (action "Try again"). The number comes from one constant `ROOM_CAMERA_LIMIT = 4` in `cameraButton.ts`, mirroring the backend default `MAX_CAMERAS`, and the sentence is built from it.
  - tile states: remote camera on but no video yet "Connecting"; peer `failed` "Video unavailable" with a "Reconnect" button (calls `reconnectPeer`); peer `reconnecting` "Reconnecting".

**Files:**
- Create: `frontend/lib/cameraTiles.ts` (pure: `buildTiles`, `tileLayout`), `frontend/lib/cameraTiles.test.ts`, `frontend/lib/cameraButton.ts` (pure: `cameraButtonModel(status, error, supported, roomFull)` returning label, pressed, disabled-look, note text and action), `frontend/lib/cameraButton.test.ts`, `frontend/lib/rtc/fakeCameraMesh.ts` (`useFakeCameraMesh`, implements `UseCameraMesh`), `frontend/lib/rtc/fakeCameraMesh.test.ts` (tests for the pure parts: parsing the query string, state machine), `frontend/lib/rtc/cameraProvider.ts` (`useRoomCamera`), `frontend/lib/useAttachStream.ts` (a hook that sets `video.srcObject`), `frontend/components/cinema/VideoGrid.tsx`, `frontend/components/cinema/VideoTile.tsx`, `frontend/components/cinema/CameraButton.tsx` (button plus its note), `frontend/components/cinema/CameraIcons.tsx` (camera on, camera off, camera blocked; same stroke style as `frontend/components/cinema/icons.tsx`), `frontend/app/camera.css` (scoped under `.cinema`).
- Modify: `frontend/components/RoomScreen.tsx` (call the provider, render the grid instead of the people row when cameras exist, pass the camera to the dock, Zen chip dot, `V` action, Escape layer), `frontend/components/cinema/ControlDock.tsx` (the camera button, next to the microphone), `frontend/components/cinema/ShortcutsModal.tsx` (one row), `frontend/lib/roomShortcuts.ts` and `frontend/lib/roomShortcuts.test.ts` (`"camera"` action and layer), `frontend/lib/useDemoRoom.ts` is not changed (T-49 adds its inert channel); in demo mode the provider turns the fake on by itself.
- Do not modify anything else. In particular, no change to `PeopleRow.tsx` (it is reused unchanged when no camera is on) and none to `CaptionStage.tsx`.

**Read these files before writing anything:** `frontend/components/RoomScreen.tsx` (`CinemaRoom`: how `speaking`, `mic`, `zenMode`, the shortcut handler and the dock are wired), `frontend/components/cinema/ControlDock.tsx`, `frontend/components/cinema/PeopleRow.tsx` (avatar, tint and initials helpers: `initials`, `speakerTint` from `frontend/components/SpeakerChip.tsx`, `TINT_VAR` from `frontend/components/cinema/tint.ts`), `frontend/components/cinema/CaptionStage.tsx`, `frontend/components/cinema/ShortcutsModal.tsx`, `frontend/lib/roomShortcuts.ts` and its test, `frontend/lib/useSpeakingIds.ts`, `frontend/app/cinema.css` (`.dock`, `.dock-btn`, `.person`, glass tokens, reduced-motion rules), `frontend/lib/useOrigin.ts` (`usePrefersReducedMotion`), `frontend/components/MicControl.tsx` (so the camera button looks like a sibling), and the merged PR #56 and #57 (dock fits 390 px; shortcuts respect dialogs).

### Steps

- [ ] **Step 1: Study real products and write the layout decision first.** Open Google Meet, Zoom (web client), Microsoft Teams and Jitsi Meet in a browser (join a test meeting alone or use their public demo rooms). For each, take screenshots of: 1, 2, 3 and 4 tiles; the active-speaker highlight; the name label; the camera-off avatar tile; the camera button in each state (on, off, blocked); the "can't access camera" message; a phone-width window (390 px). Attach them to the PR and write a table "what I copied / what I did differently / why" with at least one row per product. Write the layout decision (the table in the design decisions above, confirmed or changed with reasons) in the PR **before** writing component code. Do not copy logos or brand colours.
- [ ] **Step 2: Branch and baseline.** Claim T-50 (AGENTS.md section 2), branch `task/T-50-camera-ui`. Run the frontend checks on clean `main` and keep the counts. Take "before" screenshots of the room at 390 px and 1440 px with demo mode (`/room/demo?demo=1`): the people row, the dock, the caption stage. These are the pictures your final PR must match when no camera is on.
- [ ] **Step 3: Contract file.** If `frontend/lib/rtc/contract.ts` is not on `origin/main`, add it with exactly the text above. If it is, do not touch it.
- [ ] **Step 4: Pure logic, tests first.** Write the failing tests for `tileLayout`, `buildTiles`, `cameraButtonModel`, the `roomShortcuts` additions and the fake's pure parts; see the test list. Then implement `cameraTiles.ts` (`buildTiles({ participants, selfId, camera, speakingIds }): Tile[]` with `Tile = { id, name, language, self, kind: "video" | "avatar", state: "live" | "connecting" | "reconnecting" | "failed" | "off", stream: MediaStream | null, speaking: boolean }`), `cameraButton.ts` and the shortcut. Green.
- [ ] **Step 5: The fake** (`fakeCameraMesh.ts`), the **only** non-test fake in this task, dev-only:
  - Enabled only when `DEMO_ENABLED` (from `frontend/lib/config.ts`) is true **and** one of: the URL has `?fakecam=N` (N from 0 to 4, the number of fake remote cameras), or `NEXT_PUBLIC_FAKE_CAMERAS=1`, or the room is the demo room (`/room/demo?demo=1`, then N defaults to 2). In a production build without `NEXT_PUBLIC_ENABLE_DEMO=1` the flag does nothing (check it in Step 15).
  - Video comes from `canvas.captureStream(15)`: a 640x360 canvas per person drawing a moving gradient in that person's tint, the big initials, the name and a running frame counter, redrawn with `setInterval` (not `requestAnimationFrame`, which stops in background tabs). Remote fake people use the real participants of the room when there are any, otherwise ids `fake_1` to `fake_4` with names Ayşe, Bob, Chen, Dana.
  - Your own fake camera uses the same canvas stream unless the URL has `?fakecam_local=real`, which calls the real `getUserMedia` (to check the mirror with a real face).
  - Forced states for screenshots: `?fakecam_state=denied|unavailable|insecure|busy|limit|starting` makes `start()` end in that status (`starting` never resolves). `?fakecam_peer=failed|connecting|reconnecting` forces the state of the first fake remote.
  - Everything is cleaned up: `stop()` and unmount clear the intervals and stop the canvas tracks; no timer survives (test the pure part; prove the rest with the Chrome task manager).
  - It implements `UseCameraMesh` exactly (including `debug()` returning plausible fake numbers and `options.enabled`).
- [ ] **Step 6: The provider.** `cameraProvider.ts` exports `useRoomCamera: UseCameraMesh`. It calls the fake hook with `enabled: fakeActive` and, once T-49 is merged, the real `useCameraMesh` with `enabled: !fakeActive`, and returns the active one (both hooks are always called, in the same order, so the rules of hooks hold; the disabled one does nothing). Until T-49 is on `main`, it returns the fake only and the real import is absent; Step 14 adds it.
- [ ] **Step 7: Stream attachment.** `useAttachStream(ref, stream)`: in an effect keyed on the stream **object**, set `video.srcObject = stream` only when it differs, call `play()` and ignore a rejected promise, and on cleanup set `srcObject = null`. Never put a `MediaStream` in a `key`, a `data-` attribute or a dependency that changes every render.
- [ ] **Step 8: `VideoTile`.** One component for all tiles. Video tiles render `<video autoPlay playsInline muted>` (all three attributes: `muted` and `playsInline` are required for Safari autoplay; the stream has no audio anyway) with `aria-hidden="true"` (the label carries the meaning), no controls, `disablePictureInPicture`, `object-fit: cover`. The label bar at the bottom left: name ("You" for self), then the language code in a small chip, on a dark gradient so it stays readable on bright video. Avatar tiles reuse the avatar look of `.person` (initials in a ring in the person's tint) centred on the tile background. A tile in `connecting` shows the avatar plus a small spinner and the text "Connecting"; `reconnecting` dims the video and shows "Reconnecting"; `failed` shows the avatar, "Video unavailable" and a "Reconnect" button (minimum 44x44 px). Each tile has `role="listitem"` and an accessible name such as "Serenay, camera on, speaking". Tile entrance: 180 ms fade and scale from 0.96; none with reduced motion.
- [ ] **Step 9: `VideoGrid`.** `role="list"` named "Video tiles"; CSS grid from `tileLayout`; height budget as in the design decisions; the container uses `aspect-ratio` on tiles, not fixed pixel heights, so it works from 320 px to 2560 px wide. The grid is rendered by `CinemaRoom` between the top line and `<main>`, only when `camerasOn.length > 0` and not in Zen mode; the `PeopleRow` section is rendered exactly as before in the other case.
- [ ] **Step 10: `CameraButton` and the dock.** The button sits **next to the microphone** in the centre group of `ControlDock` (so the phone layout of PR #55 and #57 keeps its two clusters). It is a `dock-btn` with the same size rules, `aria-pressed` true when `status === "on"`, `aria-label` and `title` from `cameraButtonModel` ("Turn camera on (V)" in the title), an icon that changes with the state, a small spinner in `starting`, an amber dot when on. For `denied`, `unavailable`, `busy` and `limit` the button is **not disabled**: pressing it opens the note (and `retry()` where the model says so). The note is a small glass panel above the dock (`role="status"`), dismissible with its close button and with Escape (it is the lowest layer in `topmostLayer`; Escape closes the note only when no dialog or panel is open), and it closes by itself when the status becomes `on` or `off`. The dock must not overflow at 390 px (check `document.documentElement.scrollWidth <= 390` and measure the dock's right edge).
- [ ] **Step 11: Shortcut, dialog and Zen.** Add `"camera"` to `ShortcutAction` and `case "v"` to `resolveShortcut`; add `"cameraNote"` to `Layer` as the last entry of the order in `topmostLayer`; handle both in `CinemaRoom`'s key handler; add `{ key: "V", label: "Turn the camera on or off" }` to `SHORTCUTS` in `ShortcutsModal.tsx`. Zen: hide the grid, add the "Camera on" dot to the Focus chip while `status === "on"`.
- [ ] **Step 12: CSS** in `frontend/app/camera.css`, imported from `RoomScreen.tsx` next to `cinema.css`, every rule scoped under `.cinema`. Use the existing tokens (`--glass`, `--hair`, `--fg`, `--soft`, `--amber`, `--page`) and the tint variables. Include the `@media (prefers-reduced-motion: reduce)` block (no entrance animation, static ring, no spinner spin: replace the spinner with the static text), and `@media (max-width: 639.98px)` rules for compact tiles (smaller label, 12 px radius).
- [ ] **Step 13: Wire `CinemaRoom`.** `const camera = useRoomCamera({ selfId: room.selfId, status: room.status, participants: room.participants, ended: room.ended, camera: room.camera })`; `speaking` set stays as is and is passed to `buildTiles`; the `V` shortcut calls `camera.toggle()`; nothing else about the microphone, captions, assistant, transcript or end dialog changes. `git diff` of `RoomScreen.tsx` must read as additions plus the one conditional around the people row.
- [ ] **Step 14: Switch to the real engine.** If T-49 is already on `main` when you start this step, merge `origin/main`, change `cameraProvider.ts` to also call the real `useCameraMesh` (fake only when its flag is on), and re-run Steps 15 and 16 with real video. If T-49 is not merged yet, finish and open your PR with the fake only (state it in the PR), and then, as soon as T-49 is merged, do this step in a second small PR `T-50: use the real camera engine in the room` that contains only the provider change plus the re-run evidence of Steps 15 and 16. The DONE row for T-50 is pushed only after this step is merged.
- [ ] **Step 15: Visual and behavioural proof with the fake** (every acceptance criterion marked "fake ok"): run `npm run dev` and open `/room/demo?demo=1&fakecam=1`, `=2`, `=3`, `=4`, plus the forced-state URLs, at 390x844 and 1440x900 (Chrome DevTools device toolbar). Take the screenshots listed in the evidence. Also run a production build (`npm run build && npm start`) and check that `?fakecam=3` does nothing there.
- [ ] **Step 16: Proof with real video** (needs T-49 on `main`): two Chrome windows with fake devices or, better, one real webcam, against the real backend (instruction 6): the acceptance criteria marked "real" below, plus the GIF.
- [ ] **Step 17: Regression list, then the PR.**

**Required tests** (named tests; vitest runs only `lib/**/*.test.ts` in a node environment, so every rule that can be a pure function is one):
- `cameraTiles.test.ts`:
  - `tileLayout` returns the table above for 1 to 6 tiles in both modes, flags `lastRowCentered` for 3 compact, 5 wide and 5 compact, and clamps 0 and 7 or more (7 becomes 6, the extras are the caller's problem);
  - `buildTiles` puts yourself first, keeps the server order for the others, and keeps that order when the speaking set changes;
  - a person in `camerasOn` with a stream is a `video` tile `live`; with no stream yet it is `connecting`; with peer state `failed` it is `failed`; with `reconnecting` it is `reconnecting`; a person not in `camerasOn` is an `avatar` tile `off`;
  - your own tile is `live` only when `localStream` is not null, `connecting` while `status === "starting"`;
  - the speaking flag is set exactly for ids in the speaking set;
  - no tiles for ids that are not in `participants` (a camera message from someone who just left);
  - more than 6 participants never produce more than 6 tiles and always keep you and the speakers.
- `cameraButton.test.ts`: label, pressed state, whether the note opens, note text and action for each of the seven statuses, `insecure_context` text versus `no_camera` text, `roomFull` with status `off` shows the limit label, `supported: false` behaves like `unavailable`.
- `roomShortcuts.test.ts` (additions to the existing file): `v` and `V` give `"camera"`; Ctrl, Cmd and Alt with `v` give `null`; `interactive: true` gives `null`; `modalOpen: true` gives `null`; `topmostLayer` closes `end`, then `shortcuts`, then `assistant`, then `transcript`, then `cameraNote`, one per call; `topmostLayer` with nothing open is `null`.
- `fakeCameraMesh.test.ts`: the query parser returns the right number and forced state, ignores a number above 4 or below 0, and is inert when `DEMO_ENABLED` is false; the state machine goes `off` to `starting` to `on` to `off`; `toggle()` during `starting` does nothing; forced `denied` ends in `denied` with the matching `error.kind`.
- A source test `frontend/lib/cameraUiRules.test.ts` (reads files with `node:fs`): `components/cinema/VideoTile.tsx` contains `playsInline` and `muted`; `app/camera.css` contains `prefers-reduced-motion` and no selector outside `.cinema`; `components/RoomScreen.tsx` does not import `@/lib/rtc/fakeCameraMesh` directly (only the provider does); (that `useHandsFreeMic.ts` and `useRoomSocket.ts` are unchanged by this PR is shown by `git diff --stat` in the PR, not by a test).

**Acceptance criteria** (observe each one; "fake ok" means the fake satisfies it, "real" means it needs T-49 merged):
- U-1 (fake ok). **Nothing changes without cameras.** At `/room/demo?demo=1&fakecam=0`, 390 and 1440 px, the screenshots are visually identical to the "before" ones of Step 2 (people row, dock, captions). How: put before and after side by side in the PR.
- U-2 (fake ok). **Tile grids.** For 1, 2, 3, 4 cameras (and a 5th and 6th person without camera as avatar tiles) the grid matches the layout table at 390 px and 1440 px: columns, centring of the last row, 16:9 tiles. How: 8 screenshots (4 counts times 2 widths) and the Chrome DevTools "Elements" height of the grid container.
- U-3 (fake ok). **Captions never covered.** With 4 tiles at 390x844, 390x667 and 1440x900, the live caption block is fully visible: the bottom of the grid is above the top of the caption stage, and the dock does not overlap the last caption line. How: run in the console `const r = s => document.querySelector(s).getBoundingClientRect(); [r('[aria-label="Video tiles"]').bottom, r('main').top]` and paste the numbers (grid bottom must be less than or equal to main top); screenshot with a long caption on screen (demo mode produces captions; wait for one).
- U-4 (fake ok). **Self view mirrored, others not.** Your tile's computed `transform` is `matrix(-1, 0, 0, 1, 0, 0)` on the `<video>`, the label text reads correctly (not mirrored), and a fake remote tile has no transform. How: console `getComputedStyle(video).transform` for both, plus a real-webcam screenshot with `?fakecam_local=real` holding a sheet of paper with writing: mirrored on your tile only.
- U-5 (fake ok). **Active speaker glow.** In demo mode captions arrive and "who is talking" moves (T-42): the ring appears on the right tile, moves to the next speaker, tiles do not change order. With `prefers-reduced-motion` on (DevTools, Rendering, Emulate CSS media feature) the ring is static. How: GIF of 10 seconds; one screenshot with reduced motion on.
- U-6 (fake ok). **Camera-off avatar tiles and tile states.** An avatar tile for each person without camera; the `connecting`, `reconnecting` and `failed` tiles via `?fakecam_peer=`; pressing "Reconnect" on the failed tile calls `reconnectPeer` (console log in the fake). How: three screenshots and the console line.
- U-7 (fake ok). **Camera button states.** The seven states each look different and read correctly: off, starting (spinner), on (amber dot, pressed), denied, unavailable (no camera), unavailable (insecure), busy, limit, via `?fakecam_state=`; the note texts equal the copy above word for word; "Try again" calls `retry()`. How: screenshot of the dock and note per state at 390 px, plus one at 1440 px.
- U-8 (fake ok). **Errors never block anything.** In each forced error state the microphone button works (tap it: it goes to listening, or to its own `denied` state for a microphone reason only), captions keep arriving in demo mode, `ErrorBanner` does not appear for a camera reason. How: a screenshot per state with the mic listening and a caption on screen, and the DOM check `document.querySelector('[role="alert"]')` is null.
- U-9 (fake ok). **Dock fits.** At 390 px and 320 px the dock does not overflow horizontally, every button is at least 44x44 CSS px, the end-meeting button is reachable. How: console `[document.documentElement.scrollWidth, ...[...document.querySelectorAll('[role="toolbar"] button')].map(b => Math.round(b.getBoundingClientRect().width))]`, pasted.
- U-10 (fake ok). **Shortcut.** `V` toggles the camera when the page body has focus; nothing happens with focus in a text field (the assistant question box), with the shortcuts dialog open, with the end dialog open, or with Ctrl or Cmd held; the shortcuts dialog lists `V`; Escape closes the camera note first only when nothing else is open. How: a short GIF or a written line per case in the PR.
- U-11 (fake ok). **Zen.** Press `Z` with 3 tiles: grid, top line and people row are gone, captions remain, the Focus chip shows the camera dot when your camera is on, `Z` again restores the grid with the same video (no flicker to black, no new connection: in real mode `__cameraDebug()` is unchanged; open the page with `?camdebug=1`). How: two screenshots.
- U-12 (fake ok). **Reduced motion and keyboard.** Tab reaches every tile's "Reconnect" button and the camera button in visual order, with a visible focus ring; screen-reader names exist (`aria-label`s as listed). How: screenshot of focus ring; the accessibility tree from DevTools for the grid.
- U-13 (fake ok). **No leaks.** After 3 minutes in `?fakecam=4` and a toggle of the camera ten times, the Chrome task manager shows the tab under 400 MB and `performance.getEntriesByType('resource')` is not growing; after leaving the room the tab's CPU column in the task manager drops to about 0 percent (no fake drawing loop is still running). How: two screenshots (before and after leaving).
- U-14 (real). **Two real browsers.** Two Chrome windows (fake devices are fine) in the same room against the real backend and T-49: both tile grids show both videos within 3 seconds, the glow follows a spoken sentence, turning a camera off turns that tile into an avatar tile within 1 second. How: GIF at most 30 seconds, not committed.
- U-15 (real). **Real denial and no camera.** (a) In a Chrome window started without `--use-fake-ui-for-media-stream`, press Block on the browser's camera prompt: the "Camera blocked" note shows and the microphone still translates a sentence. (b) For "no camera", open the room in Chrome with the fake-device flag removed on a computer without a webcam (or a virtual machine), or set Site settings, Camera, to Block for `localhost` and reload: the note shows and the microphone still works. How: two screenshots, each with a caption visible on screen.
- U-16 (real). **The limit.** With `MAX_CAMERAS=2` in `backend/.env`, the third person's button ends in the limit state with the note, their camera light goes out, and a freed slot works after someone turns theirs off. How: screenshots.
- U-17. **Build checks.** `cd frontend && npm run lint && npm test && npm run build` green, test count up by the tests listed above, no new lint warning.

**Regression checks** (tick each in the PR, with the camera off and with it on): hands-free microphone start, listening, a sentence sent; captions and the "show original" toggle; "who is talking" rings in the people row (cameras off) and on tiles (cameras on); transcript drawer `T`; assistant panel `A` and its question field (typing `v` there must not toggle the camera); read-aloud mute; caption size menu; invite copy; end-meeting dialog and the recap screen; reconnect banner after stopping the backend; `/room/demo?demo=1` without a backend; the stage page and `/listen` page open and still work (you did not touch them; open them anyway).

**Required evidence in the PR (no evidence means not done).**
1. **E1** real output of `cd frontend && npm run lint && npm test && npm run build` (and the "before" counts).
2. **E2** the product study: screenshots of Meet, Zoom, Teams and Jitsi and the "copied / different / why" table, and the written layout decision.
3. **E3** screenshots at **390x844 and 1440x900**: before and after with no cameras (U-1); 1, 2, 3, 4 tiles (U-2); the seven button states (U-7); a forced-error state with captions and the microphone listening (U-8); Zen with the camera dot (U-11).
4. **E4** the console outputs of U-3, U-4 and U-9, pasted as text.
5. **E5** a screen recording or GIF (at most 30 seconds, attached to the PR or the team drive, not committed) of **two real browsers** in one room showing camera tiles plus captions, the glow moving, and a camera turned off (U-14). If T-49 is not merged yet when you open the PR, say so, attach the fake-based GIF, and attach the real one in the second PR of Step 14.
6. **E6** acceptance checklist: every U-number marked `observed` or `NOT VERIFIED: reason`, regression list ticked.
7. **E7** decisions that differ from this plan, with reasons.

A **reviewer who is not the author** checks out the PR branch, runs `npm run dev`, opens `/room/demo?demo=1&fakecam=4` at 390 px and 1440 px and personally reproduces at least U-2, U-3 and U-7 before approving; the reviewer writes `Reproduced: U-2, U-3, U-7 on <date>, <browser>` in the PR. The PR is not merged without that line. The **DONE row is pushed only after** the PR (and the Step 14 PR) is merged **and** the author (the human, not the agent) personally watched the tiles with real video in a real browser and wrote `Watched by <name> on <date> on <browser/OS>` in the PR. No evidence, no DONE.

**Instructions for AI agents working on this task** (read this whole block before you touch any file; the human who handed you this task is not watching you, so these rules are the supervision):

1. **Read first, in this order:** `AGENTS.md` (all of it), this task section (all of it, including Acceptance criteria and Common mistakes), then the real code listed under "Read these files before writing anything" below. Do not write code from memory of how WebRTC or this repo "usually" looks: open the files and use the names that are really there.
2. **One step at a time, in order.** A checkbox is ticked only after you ran the command or did the action it names and saw the result. Never tick a step you skipped, never batch-tick at the end. Tests first for logic (red, then green); show the failing output once.
3. **No fakes in production code.** No stubbed functions, hard-coded "connected" states, `TODO` bodies, swallowed errors, `// @ts-ignore`, `any` to silence the type checker, `eslint-disable` or skipped tests. Fakes live only in test files and, for T-50, in the single dev-only fake behind the flag named in that task. If something is hard, implement it fully or say in the PR that you could not.
4. **Do not weaken the existing tests.** Never delete, skip, loosen or rewrite a test that passed before your change to make it pass. If an old test fails because your change is correct, explain in the PR why and update only the assertion that is now wrong.
5. **Run the full checks and paste the real output** into the PR (the last lines with the pass counts are enough, but they must be the real ones): `cd backend && python -m pytest -q && ruff check .` and `cd frontend && npm run lint && npm test && npm run build`. A summary like "all tests pass" without the output counts as no evidence.
6. **Use the app in a real browser for every acceptance check.** Start backend and frontend, open the pages, click through, take the screenshots. No camera hardware or no permission: Chrome has fake devices, so you can still test (macOS: `open -na "Google Chrome" --args --user-data-dir=/tmp/cam-a --use-fake-device-for-media-stream --use-fake-ui-for-media-stream http://localhost:3000`; use a different `--user-data-dir` per window; Git Bash on Windows: `"/c/Program Files/Google/Chrome/Application/chrome.exe" --user-data-dir=C:/tmp/cam-a --use-fake-device-for-media-stream --use-fake-ui-for-media-stream http://localhost:3000`). The fake device draws a moving test pattern; that is accepted for T-49 and T-50 evidence, a real webcam is required in T-51.
7. **If you are blocked** (no browser you can drive, no second device, a check fails and you cannot fix it), write `NOT VERIFIED: <acceptance number>, because <reason>` in the PR description and tell the human which checks they must still do. Never write "works" for something you did not see work. A PR with an honest `NOT VERIFIED` list is a good PR; a PR that claims success without proof is a failed task.
8. **If this plan disagrees with the code or with `docs/DESIGN.md`**, stop, decide which is right by reading the code, fix the document in the same PR, and say so in the PR. Do not silently follow either.
9. **Keep everything that works working.** Run the regression list of this task before you open the PR and paste the result as a checklist.
10. **Git:** follow `AGENTS.md` exactly (claim, branch `task/T-xx-short-name`, small commits with subject and body in English, merge `origin/main` into the branch, never rebase a pushed branch, never force-push, no `.env` files, no recordings or photos of people in git). Commit subjects start with the task ID.
11. **You never mark the task DONE.** Only the human pushes the DONE row, and only after the conditions in "Required evidence" are met. Your last message to the human lists: what you did, the PR link, every `NOT VERIFIED` item, and the checks the human must watch themselves.

*Task-specific warnings for agents:* you are not allowed to "finish" this task by testing only the fake: the fake is how you work without T-49, not how you prove the product. Keep `fakeCameraMesh.ts` honest: it must follow the contract's rules (never a `localStream` unless `status` is `on`, `remoteStreams` only for people in `camerasOn`, stable map identities). Do not add a camera to the ready screen, do not change `PeopleRow.tsx`, and do not alter the caption stage's spacing: the captions are the product.

**Common mistakes:**
- Covering the captions with the grid (positioned absolute, or a height in `vh` that ignores the dock); measure with `getBoundingClientRect`, do not eyeball.
- Mirroring all tiles, or mirroring the label text, or mirroring the stream sent to others (mirror only the local `<video>` with CSS).
- A `<video>` without `muted` and `playsInline`: Safari and mobile Chrome refuse autoplay or open it full screen.
- Setting `srcObject` on every render, which restarts playback and flickers; set it once per stream object.
- Putting `MediaStream` objects into React state copies, `key`s or effect dependencies that change each render; this makes tiles flash and loops forever.
- Letting the speaker ring reorder the grid, or resize tiles (layout shift); only an outline and a shadow change.
- Animations that ignore `prefers-reduced-motion`; a pulsing ring with no static fallback.
- Treating "denied" as an error banner or disabling the microphone because the camera failed.
- Showing the button as disabled for `denied` or `unavailable`: a disabled button explains nothing and cannot be focused; keep it enabled and show the note.
- Shortcut handling that fires while typing in the assistant box, with a dialog open, or with Ctrl+V pressed (that is paste). Reuse `resolveShortcut`, never add a second key listener.
- Tile text over bright video without a gradient: unreadable labels.
- Tap targets under 44 px on phones, a dock wider than 390 px (PR #55 and #57 fixed this once already).
- Forgetting that remote streams arrive late: a person is in `camerasOn` seconds before their video exists; show "Connecting", never a black box.
- Leaving the fake enabled in production, or importing it from `RoomScreen.tsx`.
- Designing from imagination: the study of real products is Step 1 and the screenshots are evidence.

**Out of scope:** the engine and any backend change (T-49); the projector page and `/listen` (T-51); a camera preview on the ready screen; choosing between several cameras; background blur or effects; pinning or spotlighting a tile; fullscreen for a single tile; screen sharing; chat; recording; a microphone icon on tiles; resizing or dragging tiles.


### T-51: Stage video, end-to-end multi-device test and demo readiness

> **Scope update (2026-12-18, supersedes the rest of this section where they differ).** T-51 is the **code part only**: stage video (`stageVideo.ts`, `StageVideo.tsx`, the `StageScreen.tsx` wiring, `stage.css`, `StageCaption.speakerId`), the TURN doc, the DEMO.md updates and the DESIGN.md sweep with `test_design_messages.py`. It is delivered by **PR #71** (owner Alparslan). Every step and scenario that needs **physical devices or people** (Steps 10 and 11, the matrix M-1 to M-15, `docs/CAMERA-CHECK.md` results, the DEMO.md rehearsal timings) is **moved**: camera and stage checks on real devices go to **T-55** (rehearsal, two or more laptops, stage screen), phone and audience checks (M-2, M-3, M-8) go to **T-56**. The matrix below stays as the checklist they use. This removes the circular wait: T-55 and T-56 no longer depend on T-51 and can start now on current `main`. The row stays `IN PROGRESS` until PR #71 is merged, then it is set to `DONE`.

**Goal:** make it work in the hall, not only on one laptop. The projector page shows the face of whoever is speaking above the giant captions, switching smoothly as the conversation moves; the 80 audience phones are unchanged and never ask for a camera; and the whole thing is proven on **real devices on a real network**: at least two physical devices as speakers plus the stage on a third screen, on the same Wi-Fi and through the T-33 HTTPS tunnel, with the results written down in `docs/CAMERA-CHECK.md`. The demo script, the morning checklist and the "if it fails" table learn about the camera, including what to do when it fails live. Nothing in this task is finished until it has been seen working on physical hardware.

**Depends on:** T-49 (engine, signaling, `useStageCameraMesh`) and T-50 (room tiles), both `DONE`. T-39, T-40 and T-33 are already DONE. **Workstream:** D and All (integration, demo). **Parallel work:** nothing here can start before T-49 and T-50 are merged, because the test is of the joined result. Prepare while you wait: read the sections of T-49 and T-50, write the empty `docs/CAMERA-CHECK.md` table (Step 2), borrow the second and third device, and set up the tunnel of T-33 once so it is not new on the day.

**Design decisions (fixed, do not reopen):**
- The stage is a **receive-only peer**. It never opens a camera, never sends a track and never asks for permission. T-49 already built its engine (`useStageCameraMesh`, role `"stage"`); you only use it.
- **Who is featured:** only people whose video has really arrived (an entry in `remoteStreams`) can be featured. Rule, in this order: (1) someone speaking now (phase `speaking` in `room.speakers`, the T-42 signal), the one who started most recently; (2) otherwise the author of the latest caption, for 6 seconds after it arrived; (3) otherwise the person featured now, while their video exists; (4) otherwise the first person in `camerasOn` with a video. Anti-flicker rules: a new person must be speaking for at least 350 ms before they replace the current one; the current one stays at least 1500 ms; if the current video disappears the switch is immediate.
- **Smooth switching:** two stacked video layers cross-fade in 250 ms (instant with `prefers-reduced-motion`); the incoming layer is shown only after its first frame played (`playing` event), so the stage never shows a black box or a spinner.
- **No video, no change:** with no camera on in the room the stage page is exactly what it is today: the DOM has no element with class `st-video`, and screenshots match the old ones.
- **The audience phone pages never request a camera and never load camera code.** This is proven by a source test and by looking at the real page (S-6).
- **TURN stays optional.** Same Wi-Fi works with STUN only. TURN is documented, tested once with a free account and left empty in git.
- The camera is a bonus layer for the demo: if it fails live, the presenter turns it off and the translation demo goes on unchanged (Step 12 writes exactly how).

**Files:**
- Create: `frontend/lib/stageVideo.ts` (pure: `pickFeatured`), `frontend/lib/stageVideo.test.ts`, `frontend/components/StageVideo.tsx`, `docs/CAMERA-CHECK.md`, `backend/tests/test_design_messages.py` (docs drift test).
- Modify: `frontend/components/StageScreen.tsx` (call `useStageCameraMesh`, render `StageVideo`), `frontend/lib/stage.ts` and `frontend/lib/stage.test.ts` (`StageCaption.speakerId`, set from `translation.speaker_id` in `addCaption`; the participant id is already in the message), `frontend/app/stage.css` (scoped under `.stage`), `docs/DEMO.md`, `docs/MULTI-DEVICE.md` (new section "Camera video across networks (TURN)"), `docs/DESIGN.md` (final sweep, see Step 13), `frontend/lib/rtc/noRtcOutsideRooms.test.ts` (extend with the stage file rules).
- Do not modify the engine in `frontend/lib/rtc/`, the room UI, or the backend relay. A bug you find there is reported as an issue and fixed in a PR named after the owning task (`T-49: fix ...`, `T-50: fix ...`), not hidden in this one.

**Read these files before writing anything:** `frontend/components/StageScreen.tsx`, `frontend/lib/stage.ts`, `frontend/lib/viewerState.ts` and `frontend/lib/useViewerSocket.ts` (as changed by T-49), `frontend/lib/speaking.ts` (`visibleSpeakers`), `frontend/app/stage.css`, `frontend/lib/rtc/contract.ts` and `useStageCameraMesh.ts`, `docs/MULTI-DEVICE.md` (the T-33 tunnel steps and the one problem found there), `docs/DEMO.md` (all of it), `docs/FINAL-CHECK.md` (how a check report is written here), `docs/DESIGN.md` sections 2, 6 and 12, and the T-49 and T-50 sections of this plan.

### Steps

- [ ] **Step 1: Claim and baseline.** Claim T-51 (AGENTS.md section 2), branch `task/T-51-stage-video-check`. On a clean `main` that contains T-49 and T-50 run all backend and frontend checks and keep the counts. Open the stage page (`/room/<id>/stage`) with no cameras and take screenshots at 1920x1080 and 1280x720: your "before" pictures.
- [ ] **Step 2: Create `docs/CAMERA-CHECK.md` first**, with its tables and every scenario of the matrix below as a row with result `TODO`. Commit it so the team can see the plan of the test. Structure: `## Devices` (one row per physical device: name, owner, OS and version, browser and version, camera type, network), `## Networks` (Wi-Fi name type, tunnel host, mobile data), `## Scenarios` (the matrix), `## Measurements` (first frame, glass-to-glass latency, `__cameraDebug()` output per run), `## Problems found` (what broke, what was done, link to the issue or PR), `## Verdict` (can the demo use the camera: yes, yes with conditions, no, and why).
- [ ] **Step 3: Tests first for the pure logic** (`stageVideo.test.ts`, `stage.test.ts` addition; list below). Red.
- [ ] **Step 4: Implement** `stageVideo.ts`: `pickFeatured(input: { speakers: readonly SpeakerActivity[]; captions: readonly StageCaption[]; camerasOn: readonly string[]; hasStream: (id: string) => boolean; current: string | null; currentSince: number; pending: { id: string; since: number } | null; now: number }): { id: string | null; reason: "speaking" | "last_caption" | "kept" | "first_camera" | "none"; pending: { id: string; since: number } | null }` and constants `FEATURE_MIN_DWELL_MS = 1500`, `FEATURE_SPEAK_DEBOUNCE_MS = 350`, `FEATURE_AFTERGLOW_MS = 6000`. Add `speakerId` to `StageCaption` and `addCaption`. Green.
- [ ] **Step 5: `StageVideo.tsx` and the wiring.** In `StageScreen`, call `useStageCameraMesh({ selfId: room.selfId, status: room.status, participants: room.participants, ended: room.ended, camera: room.camera })`; compute the featured id with `pickFeatured` on every tick (the screen already has a 1 s `now`; use an extra 250 ms interval **only** while `pending` is not null); render `<section className="st-video" aria-label="Current speaker">` between the header and `<main>`, only when a featured stream exists and its first frame has played. Content: two stacked `<video autoPlay playsInline muted>` layers (cross-fade), the speaker's name and language chip bottom-left on a dark gradient, a ring in the speaker's tint (`TINT_TEXT`/tint from `SpeakerChip`), and a small "live" dot. The video element is `aria-hidden`; the section's label names the person.
- [ ] **Step 6: Stage CSS** in `stage.css`, every selector under `.stage`: the box is 16:9, `max-height: min(38vh, 34rem)`, centred, 20 px radius, hairline border, soft shadow; `.st-main` keeps at least 40 vh for captions; at heights under 700 px (a small projector at 1280x720) the box shrinks to `min(30vh, 18rem)`; `[data-reduced="true"]` and `prefers-reduced-motion` give instant switches. The giant captions must not change size because of the video: check `captionTier` output is the same with and without video for the same text.
- [ ] **Step 7: Prove the stage with fake devices first** (cheap, repeatable): backend and frontend running; two Chrome windows as speakers (instruction 6, fake devices) and a third as the stage at `/room/<id>/stage`. Run S-1 to S-5 of the acceptance list. Fix what is yours; file what is not.
- [ ] **Step 8: Audience unchanged** (S-6 and S-7): the static test, then the real page.
- [ ] **Step 9: TURN doc.** Add "Camera video across networks (TURN)" to `docs/MULTI-DEVICE.md`: when TURN is needed (different networks, mobile data, strict NATs; how to tell: `__cameraDebug()` shows `candidateType` `relay`, or the tile stays on "Connecting" and the stage never gets video); the three variables; where they go (`frontend/.env.local`, restart `npm run dev`; for `npm run build` they are inlined at build time, so rebuild); a **free option** that you actually used and tested (candidates to verify on their own pages the day you do it, and write down the date and the numbers you read: Metered's Open Relay free TURN, Cloudflare Realtime TURN, or your own `coturn` on a free-tier VM; never paste a credential in the repo, and say that a credential in a `NEXT_PUBLIC_` variable is visible to every visitor, so use a throw-away account and delete it after the demo); how to verify the server before the demo with the WebRTC "Trickle ICE" sample page (`https://webrtc.github.io/samples/src/content/peerconnection/trickle-ice/`: adding the TURN url, username and credential must produce a candidate of type `relay`; check that the page still exists); and what to say if nothing works (same Wi-Fi, or phone hotspot for all devices).
- [ ] **Step 10: The real-device test** (the heart of the task). Follow the matrix. For every scenario: do the steps, write the result in the table the same day, paste the `__cameraDebug()` output, take a screenshot of each screen. Use `?camdebug=1` on every page. Do not skip a scenario because it is hard: if it cannot be done, write `NOT TESTED: reason` and why it matters.
- [ ] **Step 11: Soak test** (M-12): 15 minutes, three cameras on, stage open, a sentence spoken every minute; watch CPU, temperature and memory; write the numbers.
- [ ] **Step 12: Update `docs/DEMO.md`** (see the exact items below) and rehearse the new script twice end to end with a stopwatch; write both timings and the people who ran them in its rehearsal log.
- [ ] **Step 13: DESIGN.md sweep.** Make `docs/DESIGN.md` match the code: section 6 has every message and field the code sends or accepts (T-49 wrote most; you check, you do not trust), section 12 gains "Room: camera tiles and button" and "Stage: speaker video" with the layout rules of T-50 and this task, section 2 (demo scenario) mentions the camera step. Write `backend/tests/test_design_messages.py`: every `type` literal in `backend/app/protocol.py` appears in a backticked table cell of DESIGN.md section 6, and every `ErrorCode` value appears in the error table; red when you drop one from the document, green now.
- [ ] **Step 14: Regression list, evidence, PR.**

**Matrix of scenarios** (copy into `docs/CAMERA-CHECK.md`; "Expected" is what must happen, "Measure" what you write down):

| ID | Setup | Do | Expected | Measure |
| --- | --- | --- | --- | --- |
| M-1 | Two laptops, same Wi-Fi, stage on a third screen | A and B join, both cameras on | Each laptop shows both tiles in 3 s; the stage shows the first speaker's face after they speak | time to first frame on each side (seconds), `__cameraDebug()` (candidate type should be `host`) |
| M-2 | M-1 plus a phone (iPhone Safari) joined as speaker through the HTTPS tunnel, phone on the same Wi-Fi | phone turns camera on, then speaks | laptops show the phone tile; the phone shows theirs; the stage features the phone when it speaks; the phone's microphone still produces captions | first frame, candidate type, whether the mic still worked after the camera started (yes/no) |
| M-3 | Android Chrome phone instead of the iPhone | as M-2 | as M-2 | as M-2 |
| M-4 | Phone on **mobile data** (Wi-Fi off), laptop on Wi-Fi, tunnel for the pages, **no TURN** | phone and laptop turn cameras on | Record what happens; either video works (then note the candidate type) or it does not (then it is a known limit, not a bug) | works yes/no, candidate type, time |
| M-5 | Same as M-4 **with TURN configured** | repeat | video works; candidate type `relay` | works yes/no, bitrate and latency through TURN |
| M-6 | Three speakers, each with a camera, stage on a fourth screen | speakers talk in turn: A, B, C, B, A, two at once | the stage switches without flicker; at the double-talk it keeps one person and does not flap more often than once per 1.5 s | number of switches in 60 s, any black frame (yes/no, from the recording) |
| M-7 | Four cameras on, a fifth speaker joins and tries | fifth presses the camera button | the fifth sees the limit note, the others are unaffected, the fifth can still speak and read captions | what the fifth saw |
| M-8 | Audience: at least three phones on `/listen/<room>` while M-6 runs | phones read captions, send a reaction | no camera prompt, no camera icon in the address bar, captions and reactions work, the stage shows the reaction | prompt seen yes/no, DevTools WS frames contain camera or rtc yes/no (use one phone via remote debugging or a laptop window sized like a phone) |
| M-9 | Permission denied on one device | press Block | that device has no video, the note shows, its microphone translates a sentence, the others see an avatar tile | caption latency for the sentence |
| M-10 | Camera busy or unplugged mid-call | start the camera in another app on that device, or unplug the USB camera | tile becomes an avatar tile within a few seconds (the track ends), a note or state shows, nothing crashes | what the UI showed |
| M-11 | Network blip | turn one speaker's Wi-Fi off for 10 s, then on; then restart the backend and press Reconnect | video recovers by itself within 15 s after Wi-Fi returns (ICE restart); after a backend restart and Reconnect the person joins again, turns the camera on again and the others see them (rooms are in memory, so use a new room name; note it) | time to recover |
| M-12 | Soak: three cameras, stage open, 15 minutes | speak one sentence a minute | no freeze, no growth in `chrome://webrtc-internals` connections, laptops not above 85 percent CPU and not throttling | CPU percent, memory at start and end, any freeze |
| M-13 | Glass-to-glass latency | film a millisecond clock (an online stopwatch on a phone) with device A's camera; film the screen of device B showing A's tile **next to the same clock** with a third camera or a screen recording at 60 fps; subtract | median of at least 5 samples | milliseconds, same Wi-Fi and via TURN if M-5 ran |
| M-14 | Translation unaffected | with cameras on in M-6, speak a Turkish sentence and an English one | captions arrive as in the evaluation (about 2 s with real models, instant with mock) | seconds; compare with `docs/FINAL-CHECK.md` |
| M-15 | Leave and end | one speaker leaves, then End meeting | their tile and the stage video disappear, camera lights go out on every device, the recap shows | camera light off yes/no on each device |

Targets (write the actual numbers even when you miss them): first frame within 3 s on the same Wi-Fi; median glass-to-glass at most 500 ms on the same Wi-Fi; no freeze longer than 2 s in M-12. Missing a target is allowed if it is recorded and the Verdict says what it means for the demo.

**DEMO.md changes (exact):**
1. A new beat "Camera on" (about 15 seconds) in the script after the ready screen: both speakers press **V** (or the camera button), tiles appear, the narrator says one line about faces and the stage showing the speaker. Re-time every later timestamp so the total stays 3:00 (cut narration, not the translation lines); list the new timestamps.
2. The roles table: who turns cameras on, who watches the stage.
3. Setup paragraph: cameras need `https` or `localhost`; phones need the T-33 tunnel; speakers on the same Wi-Fi, TURN only if a speaker joins from mobile data.
4. Morning checklist, new items: camera permission granted for the demo origin on each laptop (one run the day before); camera lights tested; no other app holds a camera (Zoom, Teams, FaceTime closed); stage page open on the projector with a speaker's video visible during the warm-up; `MAX_CAMERAS` not lowered in `backend/.env`; TURN variables either filled and verified (Trickle ICE page) or deliberately empty; room tiles looked at at the projector resolution.
5. "If something fails", new rows (symptom, what you see, what to do): camera blocked; no camera found; camera in use; tiles stuck on "Connecting"; video from one person only; stage shows no video; camera limit note; laptop fan loud or translation slower (turn the cameras off: the demo does not need them); **total camera failure live: the presenter presses V or the camera button to turn every camera off, says "the translation does not need cameras" and carries on with the script from the next line**.
6. Backup recording: the real-run recording now includes the camera beat, plus a second short recording of the stage switching between two speakers.

**Required tests:**
- `stageVideo.test.ts`: the person speaking now is featured; two speaking: the one who started later; a speaker without a stream is skipped; the latest caption's author is featured for 6 s after it and not after; the current person stays when nobody speaks; first camera with a stream is the fallback; none when no stream exists (`id: null`, reason `none`); a new speaker waits 350 ms (`pending` set, current unchanged), then replaces the current one; a new speaker that stops within 350 ms never replaces the current one; the current person stays at least 1500 ms even when someone else speaks; the current stream vanishing switches immediately and ignores both timers; ids not in `camerasOn` are never featured; the function does not mutate its input.
- `stage.test.ts` (additions): `addCaption` stores `speakerId`; two translations of one utterance keep one `speakerId`; older callers without the field still pass.
- `noRtcOutsideRooms.test.ts` (additions): `components/StageScreen.tsx` imports only `useStageCameraMesh` from `@/lib/rtc` and never `getUserMedia`; `components/ListenScreen.tsx`, `components/Reactions.tsx` and `app/listen/**` contain none of `@/lib/rtc`, `getUserMedia`, `RTCPeerConnection`.
- `backend/tests/test_design_messages.py`: `test_every_message_type_is_documented`, `test_every_error_code_is_documented`, `test_every_setting_in_the_env_example_is_documented` (names in `.env.example` appear in DESIGN.md section 10).
- All T-49 and T-50 tests stay green (run the whole suites).

**Acceptance criteria** (observe each; "How" says how):
- S-1. **Stage shows the speaker.** Two speakers with cameras and a stage window: when speaker A speaks, A's face is above the giant captions within 1 s of the "speaking" signal; when B speaks it cross-fades to B. How: a 30 s recording of the stage window; screenshots at 1920x1080 and 1280x720 with a long two-language caption on screen.
- S-2. **Nothing is covered or clipped.** At 1920x1080 and 1280x720 the video box, the captions, the QR join block and the audience counter do not overlap and nothing overflows (no scrollbar). How: console `[document.documentElement.scrollHeight, innerHeight, ...['.st-video','.st-main','.st-bottom'].map(s => { const r = document.querySelector(s).getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)] })]` pasted, with the video box bottom less than or equal to the main top.
- S-3. **Smooth and stable.** No black frame while switching, no flapping when two people talk at once. How: M-6 recording played frame by frame around three switches; the switch count of M-6.
- S-4. **No camera, no change.** With no camera on, the stage DOM has no `.st-video` and the screenshots equal the "before" ones of Step 1. How: console `document.querySelector('.st-video')` is `null`; side by side images.
- S-5. **Stage never asks for a camera.** No permission prompt, no camera icon in the address bar of the stage window, `navigator.permissions.query({ name: "camera" })` still says `prompt`. How: screenshot and the console line.
- S-6. **Audience pages unchanged.** On `/listen/<room>` (a phone or a phone-sized window) there is no camera prompt, no camera icon, `navigator.permissions.query({ name: "camera" })` says `prompt`, the WS frames (DevTools, Network, WS) contain no `camera` or `rtc_*`, and a search for `RTCPeerConnection` across the loaded JavaScript (Sources, Search all files) finds nothing. How: screenshots of all four.
- S-7. **Audience still works with cameras on.** Three phones (or windows) read captions in two languages and send reactions while M-6 runs; the reactions float on the stage next to the video. How: recording.
- S-8. **Real devices.** `docs/CAMERA-CHECK.md` lists at least two physical devices as speakers and a third screen as stage, at least one phone, with model, OS, browser version and network for each, and every scenario M-1 to M-15 has a result (`PASS`, `FAIL` with a link to the issue, or `NOT TESTED` with a reason). How: the file in the PR; the reviewer reads it.
- S-9. **Via the tunnel.** M-2 or M-3 was run through the T-33 tunnel over https (the page address in the screenshot starts with `https://` and is not `localhost`). How: a screenshot of the phone with the address visible.
- S-10. **Measured.** First-frame times, `__cameraDebug()` outputs, the CPU and memory numbers of M-12 and the median of at least five latency samples (M-13) are in the file with their method. How: the Measurements table.
- S-11. **TURN documented and tested.** The new `docs/MULTI-DEVICE.md` section exists, names the free option used with the date it was checked, and the Trickle ICE page produced a `relay` candidate with it (screenshot, credential hidden). The repository contains no TURN credential (`git grep -n "NEXT_PUBLIC_TURN" ` shows only empty values and documentation). How: screenshot and the grep output.
- S-12. **DEMO.md.** The camera beat, the checklist items and the failure rows exist; two timed rehearsals are logged, each at most 3:00 plus 10 seconds; the failure drill "camera dies live" was actually performed once and the log says how long it took to carry on. How: the file.
- S-13. **DESIGN.md matches the code.** `python -m pytest -q backend/tests/test_design_messages.py` is green and fails when a message is removed from the document (try it once and say so). How: both outputs in the PR.
- S-14. **Checks green.** `cd backend && python -m pytest -q && ruff check .` and `cd frontend && npm run lint && npm test && npm run build` green with higher test counts than before.
- S-15. **Everything else still works** (regression list below).

**Regression checks** (run on real devices where possible, tick each): captions both ways with real models (`docs/DEMO.md` setup) with cameras on and off; hands-free microphone on laptop and phone; "who is talking" rings and tile glow; read-aloud and dubbing; reactions from phones; audience counter; QR join; T-47 subtitle download; T-48 meeting clock; AI assistant panel; shortcuts including `V`; End meeting, recap, transcript download; the demo script of `docs/DEMO.md` start to finish; `/room/demo?demo=1` without a backend; the stage with no camera at all.

**Required evidence in the PR (no evidence means not done).**
1. **E1** real output of `cd backend && python -m pytest -q && ruff check .` and `cd frontend && npm run lint && npm test && npm run build` (with the "before" counts of Step 1).
2. **E2** `docs/CAMERA-CHECK.md` complete (the PR shows it): devices, networks, scenarios M-1 to M-15 with results, measurements, problems found, verdict.
3. **E3** screenshots: stage at 1920x1080 and 1280x720 with video and long captions; stage before and after with no camera; the room on the phone at 390 px width and on a laptop at 1440 px width during M-2; phone showing the https address; the audience page checks of S-6.
4. **E4** a recording or GIF (at most 60 seconds, **not committed**: attach it to the PR or put it in the team drive and link it) in which **three real screens are visible**: two physical devices showing camera tiles plus captions, and the stage showing the speaker video; plus the frame-by-frame observation of S-3 in words.
5. **E5** the pasted console outputs of S-2, S-4, S-5 and S-6, and of `__cameraDebug()` for M-1, M-2 and M-5.
6. **E6** acceptance checklist (S-1 to S-15, each `observed` or `NOT VERIFIED: reason`) and the regression list ticked.
7. **E7** the filled-in rehearsal log of `docs/DEMO.md` and the failure drill result.
8. **E8** decisions that differ from this plan and why.

A **reviewer who is not the author** checks out the PR branch, runs backend and frontend with fake devices (instruction 6) and personally reproduces at least S-1 and S-6 (a stage window with two speaker windows, and a phone-sized `/listen` window) and reads `docs/CAMERA-CHECK.md` for contradictions with the screenshots; the reviewer writes `Reproduced: S-1, S-6 on <date>, <browser>` in the PR. The PR is not merged without that line. The **DONE row is pushed only after** the PR is merged **and** the author (the human, not the agent) personally ran at least M-1 and M-6 on physical hardware with this branch and wrote `Watched by <name> on <date> on <devices>` in the PR. A task whose `docs/CAMERA-CHECK.md` has no physical device in it is not done, whatever else is green.

**Instructions for AI agents working on this task** (read this whole block before you touch any file; the human who handed you this task is not watching you, so these rules are the supervision):

1. **Read first, in this order:** `AGENTS.md` (all of it), this task section (all of it, including Acceptance criteria and Common mistakes), then the real code listed under "Read these files before writing anything" below. Do not write code from memory of how WebRTC or this repo "usually" looks: open the files and use the names that are really there.
2. **One step at a time, in order.** A checkbox is ticked only after you ran the command or did the action it names and saw the result. Never tick a step you skipped, never batch-tick at the end. Tests first for logic (red, then green); show the failing output once.
3. **No fakes in production code.** No stubbed functions, hard-coded "connected" states, `TODO` bodies, swallowed errors, `// @ts-ignore`, `any` to silence the type checker, `eslint-disable` or skipped tests. Fakes live only in test files and, for T-50, in the single dev-only fake behind the flag named in that task. If something is hard, implement it fully or say in the PR that you could not.
4. **Do not weaken the existing tests.** Never delete, skip, loosen or rewrite a test that passed before your change to make it pass. If an old test fails because your change is correct, explain in the PR why and update only the assertion that is now wrong.
5. **Run the full checks and paste the real output** into the PR (the last lines with the pass counts are enough, but they must be the real ones): `cd backend && python -m pytest -q && ruff check .` and `cd frontend && npm run lint && npm test && npm run build`. A summary like "all tests pass" without the output counts as no evidence.
6. **Use the app in a real browser for every acceptance check.** Start backend and frontend, open the pages, click through, take the screenshots. No camera hardware or no permission: Chrome has fake devices, so you can still test (macOS: `open -na "Google Chrome" --args --user-data-dir=/tmp/cam-a --use-fake-device-for-media-stream --use-fake-ui-for-media-stream http://localhost:3000`; use a different `--user-data-dir` per window; Git Bash on Windows: `"/c/Program Files/Google/Chrome/Application/chrome.exe" --user-data-dir=C:/tmp/cam-a --use-fake-device-for-media-stream --use-fake-ui-for-media-stream http://localhost:3000`). The fake device draws a moving test pattern; that is accepted for T-49 and T-50 evidence, a real webcam is required in T-51.
7. **If you are blocked** (no browser you can drive, no second device, a check fails and you cannot fix it), write `NOT VERIFIED: <acceptance number>, because <reason>` in the PR description and tell the human which checks they must still do. Never write "works" for something you did not see work. A PR with an honest `NOT VERIFIED` list is a good PR; a PR that claims success without proof is a failed task.
8. **If this plan disagrees with the code or with `docs/DESIGN.md`**, stop, decide which is right by reading the code, fix the document in the same PR, and say so in the PR. Do not silently follow either.
9. **Keep everything that works working.** Run the regression list of this task before you open the PR and paste the result as a checklist.
10. **Git:** follow `AGENTS.md` exactly (claim, branch `task/T-xx-short-name`, small commits with subject and body in English, merge `origin/main` into the branch, never rebase a pushed branch, never force-push, no `.env` files, no recordings or photos of people in git). Commit subjects start with the task ID.
11. **You never mark the task DONE.** Only the human pushes the DONE row, and only after the conditions in "Required evidence" are met. Your last message to the human lists: what you did, the PR link, every `NOT VERIFIED` item, and the checks the human must watch themselves.

*Task-specific warnings for agents:* you cannot do M-2 to M-5, M-8 to M-13 alone: they need physical devices, a phone, a second network and a human. Do not fill `docs/CAMERA-CHECK.md` with invented numbers or "expected" results; never write `PASS` for a scenario you did not run. Do everything that does not need hardware (code, tests, docs, fake-device runs, the TURN instructions, the DEMO.md text), prepare the exact checklist for the human, and report every unrun scenario as `NOT TESTED: needs <what>` in the PR so the human knows what to do on the day. Never commit a photo, recording or screenshot with a person's face; screenshots in the PR only, or blurred. Look up current facts about free TURN offers on the provider's own page and write the date; do not rely on memory.

**Common mistakes:**
- Testing only on one laptop with two tabs: tabs share the camera and the network, so almost every real problem (NAT, Wi-Fi isolation, Safari) is invisible. The scenario table exists for this reason.
- Public or hotel Wi-Fi with **client isolation**: devices on the same SSID cannot reach each other, so peer video fails while the WebSocket (through the internet) works. If M-1 fails, test on a phone hotspot before blaming the code, and write it down.
- `http://192.168.x.x` on a phone: no camera there, because the page is not a secure origin. Use the T-33 tunnel (https). Our video elements are `muted` and `playsInline`, which Safari requires before it plays them automatically.
- Picking the featured speaker from the caption text or from names instead of participant ids, so two people called "Guest" or a renamed person break it.
- A stage that shows a black rectangle while the first frame loads: show the box only after `playing`.
- Flapping between two people who talk at once because there is no dwell time.
- `object-fit: contain` on the stage box (black bars on a projector); use `cover` with a 16:9 box.
- The stage tab throttled in the background: `setInterval` slows to once a second and `requestAnimationFrame` stops in a hidden tab; keep the stage window visible while testing.
- Forgetting that `NEXT_PUBLIC_*` values are fixed at build time: after changing the TURN variables rebuild (`npm run build`) or restart `npm run dev`.
- Leaving the TURN credential in `frontend/.env.local` on a shared machine or in a screenshot.
- Marking a scenario `PASS` from memory. Each result needs the date, the device and a screenshot or recording.
- Rehearsing the demo with the camera off because "it works" and then enabling it on the day.

**Out of scope:** changes to the engine, the signaling or the room tiles (open an issue or a fix PR against T-49 or T-50); a media server (SFU), recording video, WebRTC audio, camera on the audience phones, a camera preview on the ready screen, choosing between several cameras; deploying anything to the cloud; paying for a TURN service (free options only; ask the human before any spend).

### T-52: Live streaming captions while you speak

**Goal:** nothing appears while a person talks. Baseline (dev Mac, Whisper `small` float32 beam 1, NLLB CT2 int8): the segmenter waits 800 ms of silence, sends the whole utterance, speech to text takes about 0.5 s and translation about 0.2 s, so the caption arrives about 0.75 s after sending and about 1.5 s after the speaker stops; dubbing follows 0.5 to 0.8 s later. After this task interim words show on the room, the stage and `/listen` about 0.7 to 1 s after speech starts, dim and italic, and the final caption replaces them in place. Transcript, recap, analytics, highlights and dubbing see finals only.

**Depends on:** T-35, T-38, T-42, T-39 (DONE). **Workstream:** B, C, D. **Owner:** Alparslan (in progress), parallel with T-53. **Out of scope:** Whisper on GPU or MLX (decided against for now).

**Design:** growing window re-transcribed (no streaming state in faster-whisper): first `partial_utterance` after 400 ms of speech, then every 900 ms, window up to 10 s, from the same MediaRecorder started with `start(250)` (WebM prefix is valid audio). The utterance id is created at segmenter `start` and shared by partials and the final. Server: one partial per speaker in flight, run only when the model semaphore is free (never queued, so finals are never delayed), stale partials (lower `seq`, or final already received) dropped, no `error` ever sent for a partial, at most one per 700 ms and 40 per utterance. Broadcast `caption_partial` `{utterance_id, seq, speaker_id, speaker_name, source_language, target_language, source_text, text|null, ts}` with the same fan-out as `translation` plus the sender; interim translation throttled (`PARTIAL_TRANSLATE`). Settings: `PARTIAL_CAPTIONS=1` (kill switch), `PARTIAL_FIRST_MS`, `PARTIAL_EVERY_MS`, `PARTIAL_MAX_WINDOW_MS`, `PARTIAL_MIN_INTERVAL_MS`, `PARTIAL_TRANSLATE`. UI: partials live in their own `partials` state (never in `lines`), rendered as `.cap-partial` in the slot of the next line with reserved height; the "is speaking" placeholder hides while a partial is visible; German works like the others.

**Files:** new `backend/app/partial.py`, `frontend/lib/partialPlan.ts`, `frontend/lib/partialCaptions.ts` (+ tests), `backend/eval/run_partial_latency.py`; modify `backend/app/protocol.py`, `main.py`, `config.py`, `.env.example`, `frontend/lib/useRecorder.ts`, `useHandsFreeMic.ts`, `protocol.ts`, `useRoomSocket.ts`, `roomState.ts`, `viewerState.ts`, `stage.ts`, `RoomScreen.tsx`, `cinema/CaptionStage.tsx`, `StageScreen.tsx`, `ListenScreen.tsx`, `docs/DESIGN.md` (sections 6, 10), `docs/EVALUATION.md`. Not `segmenter.ts` (T-53).

**Acceptance:** (1) first interim words visible at most about 700 ms after speech starts on the dev Mac (about 1.1 s translated); (2) median speaker-stops-to-final not more than 100 ms worse than before; (3) the final replaces the interim text in place, no flicker or jump; (4) transcript, `.srt`, recap and dubbing contain no interim text; (5) visible on the room, stage and a 390 px `/listen` in tr, en, de; (6) `PARTIAL_CAPTIONS=0` restores today's behaviour; (7) a before/after latency table with CPU numbers from `run_partial_latency` in `docs/EVALUATION.md`.

**Tests:** backend (mock models): partial delivered, dropped when the model is busy, dropped when stale after the final, lower `seq` dropped, rate limit, no `error` on bad audio, no transcript entry, no tts, two speakers both get partials, German language passed; frontend: `partialPlan` timing, `partialCaptions` reducer (add, replace by final, expire), `roomState` keeps partials out of `lines`, protocol parsing. Check commands: `cd backend && python -m pytest -q && ruff check .`; `cd frontend && npm run lint && npm test && npm run build`. Verify in a real browser with two windows and the stage.

### T-53: Faster sentence end (adaptive end-of-speech)

**Goal:** the segmenter waits a fixed 800 ms (`SILENCE_MS`) after the speaker stops before sending, the biggest piece of the baseline (about 1.5 s from stop to caption). Make the wait adaptive: about 450 to 600 ms when the sentence clearly ended (falling energy), 800 ms for very short fragments, never below 600 ms in a noisy room, so the median wait is at most 550 ms without chopping sentences.

**Depends on:** T-35 (DONE). **Workstream:** D. **Owner:** Alparslan (in progress), parallel with T-52. **Out of scope:** Whisper on GPU or MLX; a neural VAD.

**Files:** modify `frontend/lib/segmenter.ts` and `segmenter.test.ts` (old tests stay), new `frontend/lib/endpointing.ts` + test (pure `chooseWait`, constants `SILENCE_MS_FAST=450`, `SILENCE_MS_NORMAL=600`, `SILENCE_MS_LONG=800`, bounds), a small measurement script `frontend/tools/endpointing-eval.ts` over recorded or synthetic tr/en/de clips with mid-sentence pauses (split errors and wait at fixed 800, 650, 500 and adaptive), `docs/EVALUATION.md` (table), `docs/DESIGN.md` section 8. Not `useHandsFreeMic.ts` or anything T-52 owns.

**Acceptance:** (1) median end-of-speech wait at most 550 ms on the clean set; (2) split-error rate at most the 800 ms rate plus 2 percentage points; (3) a 4 s sentence with a 500 ms mid-sentence pause stays one caption; (4) works with pink noise at SNR 20 dB; (5) cough still discarded, `flush` still immediate, `MIN_SPEECH_MS` and the `start` event unchanged (T-52 uses them); (6) table in `docs/EVALUATION.md`.

**Tests:** segmenter unit tests with synthetic envelopes for each rule (short fragment, falling trail, abrupt stop, long utterance, mid-sentence pause kept together, noisy room floor, bounds, flush, max segment, cough) and `chooseWait` boundaries; the measurement script on a fake envelope. Checks as in T-52. Verify with a real microphone: five sentences with and without a mid-sentence pause.

**Interaction:** T-52 and T-53 own different files and can merge in either order; whoever merges second re-runs the other's checks.

---

### T-54: Record our own voices for the demo meeting

**Goal:** the built-in recorded demo room `canli-demo` (branch `feat/recorded-demo-room`, recording data under `backend/app/demo/`, rebuilt by its generator script) replays a saved meeting of three people: Serenay (Turkish), Mark (English), Lena (German). Today the "original voice" for same-language listeners is a macOS `say` voice, which sounds robotic. After this task the original clips are **three real teammates reading the demo script**, and the replay plays those human voices for same-language listeners. Time box: 1 to 2 hours for one coordinating person plus 3 readers for about 10 minutes each.

**Depends on:** the PR of `feat/recorded-demo-room` merged into `main` (Alparslan; if it is not merged yet, branch from it and say so in the PR). **Workstream:** All (demo). **Owner:** unclaimed (claim as in `AGENTS.md` section 2). **Out of scope:** changing the script text, the translations, the dubbing voices or the replay code; a recording studio; cloning anyone's voice.

**Read these first:** the script and the generator under `backend/app/demo/` (find the script file, the generator, and the place where original clips are read: `ls backend/app/demo` and read the generator's `--help` and its top-of-file comment), `docs/DEMO.md`.

**Steps:**
- [ ] **Step 1: Claim and baseline.** Claim T-54, branch `task/T-54-own-voices`, `git pull`. Run the generator once as it is today (command from its `--help`) and keep the output; open `canli-demo` once and note what the same-language voice sounds like now.
- [ ] **Step 2: Print the reading sheet.** From the script file produce a plain list `turn number, speaker, language, exact text`, one block per speaker (Serenay Turkish, Mark English, Lena German). Put it in `docs/DEMO-VOICES.md` (new, English headings, the lines themselves in their own language). This is what the readers read from.
- [ ] **Step 3 (HUMAN): Record.** Three teammates, one per language, each a native or confident speaker of it. Quiet room, door closed, phone or laptop microphone 20 to 30 cm from the mouth, no background music, no fan. One take per turn, read at a natural meeting pace, pause 1 s before and after, redo the take on any stumble. WAV or M4A. Name every file exactly as the generator expects (look at how it names or finds a turn; if it has no input folder yet, use `backend/app/demo/originals/<turn-number>-<speaker>.<ext>` and say so in `docs/DEMO-VOICES.md`). An AI agent cannot do this step.
- [ ] **Step 4: Check the audio.** Play every file once. Convert as the generator needs (mono, 16 kHz or 24 kHz, trim silence; `ffmpeg` command in the doc). Listen for clipping, noise and cut-off words; redo bad takes.
- [ ] **Step 5: Wire the clips into the generator.** If the generator already has an option for external original clips, use it. If it has not, add the smallest possible option (for example `--originals <folder>`) that uses the human clip instead of `say`, with a test. Do not change anything else in it.
- [ ] **Step 6: Rebuild the recording.** Run the generator with real Whisper (not mock) so the transcripts come from your voices. The generator output must show, per turn, the Whisper transcript next to the script line. Compare them: any turn where the transcript differs from the script in more than punctuation or one small word is re-recorded (Step 3) or, if Whisper is wrong and the voice is right, listed in the PR as a known difference.
- [ ] **Step 7: Check the replay.** Start backend and frontend, join `canli-demo` once as Turkish, once as English, once as German (three windows or one after another). Each listener must hear the real human voice of the speaker of their own language, and the captions must match the script.
- [ ] **Step 8: Commit** the recording data and clips (keep the repo small: clips under 150 KB each or 16 kHz mono; no raw phone files in git, put those on the team drive and link them in `docs/DEMO-VOICES.md`), run the checks of `AGENTS.md`, open the PR.

**Acceptance:** (1) every original clip is a real human recording (not `say`), one per turn, named as documented; (2) the generator rebuilds the recording from them with one documented command; (3) the Whisper transcript of every turn matches the script line, or the difference is listed; (4) in `canli-demo` a listener of each of the three languages hears the real voice of their own language and the captions equal the script; (5) all existing backend tests still pass.

**Required evidence in the PR (no evidence, no merge):** the generator output with the script-versus-transcript comparison for every turn; a table `turn / speaker / who recorded it / file / duration / transcript matches (yes/no)`; a screen recording (at least 40 s) of `canli-demo` replaying with sound, one per language or one recording where the language is switched; a screenshot of the captions at 390 px and 1440 px; the real output of `cd backend && python -m pytest -q && ruff check .`; names of the three readers. Anything not done: `NOT TESTED: ...`.

**Instructions for AI agents (read before touching anything):** the human who handed you this task is not watching you. (1) You cannot do the **human parts** marked below (speaking, holding phones, watching a screen on a real device); do not pretend to. Prepare everything else, then tell the human exactly what to do and wait for the results they bring. (2) **Never fake a result:** no invented timings, no screenshots you did not take, no ticked boxes for steps you did not run. Anything not seen working is written explicitly as `NOT TESTED: <what>, because <reason>` in the PR and in the doc. (3) Paste real command output, not summaries. (4) The task is DONE only after the PR is merged **and** the author has personally watched the result work (AGENTS.md section 2); a PR without the required evidence is not merged.

### T-55: Live demo rehearsal and backup video

**Goal:** nobody has yet run the whole presentation, with real models, on the machine that will be used, with real people. After this task the team has rehearsed the full flow of `docs/DEMO.md` end to end with a timer, every glitch is an issue with a screenshot, `docs/DEMO.md` has real timings, and a **backup video** of one good full run exists in case the live demo fails. Time box: 1 to 2 hours, needs 3 people (two speakers, one driver) and the demo laptop.

**Depends on:** T-49 and T-50 (camera engine and tiles, DONE), T-33 (tunnel), the recorded room `canli-demo`. **Can start now on current `main`**: it no longer waits for T-51; if the stage video of PR #71 is not merged yet, rehearse without it and record `NOT TESTED: stage video, T-51 not merged` for that beat, and re-run that beat once it is merged. This task also owns the real-device camera and stage checks moved out of T-51 (matrix M-1, M-6 and M-9 to M-15 in the T-51 section, results in `docs/CAMERA-CHECK.md`). **Workstream:** All (demo). **Owner:** unclaimed. **Out of scope:** fixing the glitches (each becomes an issue and a fix PR named after the owning task); changing the script.

**Read first:** all of `docs/DEMO.md`, `docs/MULTI-DEVICE.md`, `docs/CAMERA-CHECK.md` (if it exists on `main`; otherwise create it from the T-51 matrix).

**Steps:**
- [ ] **Step 1: Claim and prepare.** Claim T-55, branch `task/T-55-rehearsal`. On the demo laptop: `git pull`, backend with real models (`MOCK_MODELS=0`, `WHISPER_MODEL=small`), frontend, warm-up done (morning checklist of `docs/DEMO.md`). Charge everything, headphones for the driver.
- [ ] **Step 2 (HUMAN): Set up the hall.** Projector or external screen shows the stage page (`/room/<id>/stage`). Start the T-33 tunnel and show the QR. Two other laptops or phones join through the tunnel URL. A third person is the narrator with a stopwatch.
- [ ] **Step 3 (HUMAN): Start the screen recording** (macOS Cmd+Shift+5 or Windows Win+Alt+R) of the laptop screen **with system and microphone audio**, then run the whole flow in order: open the recorded room `canli-demo` and let it play to the end once (how long: ____); then a live room: two people join with camera on, speak 4 lines (Turkish and English alternately) so captions and dubbing run both ways; reactions are sent from the phones and must appear on the stage; press End meeting and wait for the recap and summary; Download transcript.
- [ ] **Step 4 (HUMAN): Time it.** For each block of `docs/DEMO.md` write the real start and end time, the slowest caption delay, and the time from End meeting to the summary.
- [ ] **Step 5: Run a second full rehearsal** exactly as on demo day (same places, same people, new room name). Second recording; keep the better one as the backup.
- [ ] **Step 6: Fill `docs/DEMO.md`.** The Rehearsal table (both runs: date, room, laptop, real duration, what went wrong, fixed by), the timing notes line, the room name, the "Who presents" roles table (real names), and under "Backup recordings" the link of the real-run video on the team drive (the file stays out of git) and the path on the laptop and the USB stick. Fix the wording of any script step that did not match what you saw.
- [ ] **Step 7: Open one GitHub issue per glitch** (wrong caption, late dubbing, camera not showing, tunnel drop, anything odd), each with a screenshot or a clip timestamp, what you did, what you expected, what happened, and the owning task. Link the issues in the PR.
- [ ] **Step 8: Failure drill.** Once, on purpose: turn the Wi-Fi off during the live part (or kill the backend) and follow the "If something fails" table of `docs/DEMO.md` to the backup video. Write how many seconds it took and what was awkward.

**Acceptance:** (1) two full timed runs are in the table with real numbers; (2) a screen recording of a full run with audio exists on the team drive and its link is in `docs/DEMO.md`; (3) every glitch seen has an issue with a screenshot; (4) the roles table has real names; (5) the failure drill was done and its result written.

**Required evidence in the PR:** the diff of `docs/DEMO.md`; the team drive link and the duration and size of the backup video (open the link in a private window to prove it is shared with the team); two screenshots of the stage page during the run (1920x1080), one of a phone joined through the tunnel with the address visible, one of the recap; the list of issue links; the stopwatch table; the names of the people who took part. Anything not done: `NOT TESTED: ...`.

**Instructions for AI agents (read before touching anything):** the human who handed you this task is not watching you. (1) You cannot do the **human parts** marked below (speaking, holding phones, watching a screen on a real device); do not pretend to. Prepare everything else, then tell the human exactly what to do and wait for the results they bring. (2) **Never fake a result:** no invented timings, no screenshots you did not take, no ticked boxes for steps you did not run. Anything not seen working is written explicitly as `NOT TESTED: <what>, because <reason>` in the PR and in the doc. (3) Paste real command output, not summaries. (4) The task is DONE only after the PR is merged **and** the author has personally watched the result work (AGENTS.md section 2); a PR without the required evidence is not merged.

### T-56: Phone audience test with real devices

**Goal:** the audience joins from their own phones (QR code, `/listen`, T-40). Until now it was tried in desktop browsers with a narrow window. After this task it has been tried on **at least three real phones** (at least one iPhone with Safari and at least one Android phone with Chrome) over the T-33 tunnel, and the result is written down per device. Time box: 1 to 2 hours, needs the three phones and the demo laptop.

**Depends on:** T-40 and T-33 (DONE). **Can start now on current `main`** (no wait for T-51). This task also owns the phone-side camera checks moved out of T-51 (matrix M-2, M-3 and M-8 in the T-51 section; speaker phones join the room, audience phones never ask for a camera). **Workstream:** D and All. **Owner:** unclaimed. **Out of scope:** fixing what fails (each failure becomes an issue and a fix PR named after the owning task); desktop browsers; the speaker side.

**Read first:** `docs/MULTI-DEVICE.md` (tunnel steps), `docs/CAMERA-CHECK.md` (table style, if it exists on `main`), the T-40 section of this plan, `docs/DEMO.md`.

**Steps:**
- [ ] **Step 1: Claim and prepare.** Claim T-56, branch `task/T-56-phone-check`. Create `docs/PHONE-CHECK.md` with this table (one row per device and check; empty cells are written `NOT TESTED`): `device / OS version / browser and version / check / result (pass, fail, NOT TESTED) / evidence (screenshot file name) / note`. Screenshots go to `docs/screenshots/phone-check/` (PNG, under 500 KB each).
- [ ] **Step 2 (HUMAN): Start the room.** Backend with real models, frontend, the T-33 tunnel, a live room with one speaker laptop and the stage page on a screen. The stage page shows the QR.
- [ ] **Step 3 (HUMAN): For each phone** (three or more): scan the QR with the normal camera app, open the link, and check one by one, taking a screenshot of each result: (a) the page opens over `https://` and the address is visible; (b) it asks for **no camera and no microphone** permission; (c) pick Turkish, then English, then German, and check that live captions arrive in that language while a speaker talks; (d) the caption text is readable without zooming (font size, contrast, no horizontal scroll); (e) send three different reactions: each must appear on the stage screen within about 2 s (photograph the stage); (f) switch on read-aloud dubbing and check that sound comes out of the phone (silent switch off, volume up) and does not talk over itself; (g) lock the screen for 10 s and unlock: it reconnects and the captions continue; (h) rotate to landscape and back.
- [ ] **Step 4: Write the results** into `docs/PHONE-CHECK.md` honestly. A check you could not do on a device is `NOT TESTED: reason`, not an empty cell and not "pass".
- [ ] **Step 5: Issues.** One issue per failure with the screenshot, the device and the steps. Link them in the PR.
- [ ] **Step 6: Summary section** at the top of `docs/PHONE-CHECK.md`: how many phones, which models, what passed everywhere, what must be avoided in the live demo (for example "iPhone read-aloud only starts after one tap").

**Acceptance:** (1) at least 3 real phones, at least one iPhone Safari and one Android Chrome, each with its OS and browser version in the table; (2) checks (a) to (h) have a result per phone; (3) no camera or microphone prompt on any phone; (4) all three languages were seen as captions on at least one phone each; (5) reactions were seen on the stage and dubbing was heard on at least one iPhone and one Android phone, or the failure has an issue; (6) every failure has an issue.

**Required evidence in the PR:** `docs/PHONE-CHECK.md` and the screenshots, at least one per phone per check (a), (c), (e), (f), the stage photograph for reactions, a short screen recording from one iPhone and one Android phone (at least 20 s, captions arriving), the issue links, and the names of the people who held the phones. Anything not done: `NOT TESTED: ...`.

**Instructions for AI agents (read before touching anything):** the human who handed you this task is not watching you. (1) You cannot do the **human parts** marked below (speaking, holding phones, watching a screen on a real device); do not pretend to. Prepare everything else, then tell the human exactly what to do and wait for the results they bring. (2) **Never fake a result:** no invented timings, no screenshots you did not take, no ticked boxes for steps you did not run. Anything not seen working is written explicitly as `NOT TESTED: <what>, because <reason>` in the PR and in the doc. (3) Paste real command output, not summaries. (4) The task is DONE only after the PR is merged **and** the author has personally watched the result work (AGENTS.md section 2); a PR without the required evidence is not merged.


### T-57: Camera and mic preview on the ready page

**Goal:** make the ready page a Meet-style lobby. Before pressing Join the person sees themselves (mirrored), sees a live microphone level meter, can switch the camera and the microphone on or off, and the choice is carried into the room (camera starts on or off as chosen). The demo opens with a real lobby instead of a text card.

**Depends on:** T-50 (DONE). **Workstream:** D, C. **Owner:** unclaimed (claim as in `AGENTS.md` section 2). **Priority:** Must. Time box 1 to 2 hours for one person with an AI agent. **Independent** of T-57 to T-60 (the other three) and of all human tasks: it owns the files below, and shared files (`RoomScreen.tsx`, `ControlDock.tsx`, `protocol.py`, `main.py`, `protocol.ts`, `roomState.ts`) get only small, additive edits: whoever merges second merges `origin/main` and keeps both. Visible in the demo.

**Decisions (fixed):**
- The preview uses its own stream from `openCamera` in `frontend/lib/rtc/camera.ts`, and **stops every track** when the page unmounts, on Join (the room opens its own) and on camera off. No camera code on `/listen` or the stage.
- Mirror is CSS only (`transform: scaleX(-1)` on the preview element), never on what peers receive.
- The mic meter uses a separate audio-only `getUserMedia` and a `AnalyserNode` (RMS to 0..1, smoothed); it never records or sends anything. The "microphone off" toggle only decides whether the room starts with the hands-free mic enabled.
- The choice travels in `sessionStorage` through `frontend/lib/session.ts` (`JoinInfo` gets optional `camera: boolean` and `mic: boolean`, defaults false and true); the room reads it once at mount.
- Permission denied or no device: a calm one-line note, the toggles disabled, Join still works.

**Files:** new `frontend/components/LobbyPreview.tsx`, `frontend/lib/useLobbyPreview.ts`, `frontend/lib/levelMeter.ts` (pure RMS and smoothing) with tests and `frontend/app/lobby.css` scoped under `.ready-page`; modify `frontend/components/ReadyScreen.tsx` (render the preview above the PipelineCheck card), `frontend/lib/session.ts` (+ test), and a small read of the choice in `frontend/components/RoomClient.tsx` / `RoomScreen.tsx` (start camera if chosen: use the existing `useRoomCamera` start path, do not duplicate it). Do not touch `frontend/lib/rtc/camera.ts` except to export a helper if unavoidable (say so in the PR). Not the backend.

**Read first (verify the names by opening them; if one moved, use the new name and say so in the PR):** `frontend/components/ReadyScreen.tsx`, `ReadyClient.tsx`, `PipelineCheck.tsx`, `frontend/lib/rtc/camera.ts` and `camera.test.ts`, `frontend/lib/rtc/cameraProvider.ts`, `frontend/lib/session.ts`, `frontend/lib/useHandsFreeMic.ts` (how the mic starts), `frontend/components/RoomScreen.tsx` (where the camera hook is started), `frontend/components/cinema/CameraButton.tsx`, `frontend/lib/cameraButton.ts`, `docs/DESIGN.md` section 12, the T-50 section of this plan.

**Steps:**
- [ ] **Step 1: Claim, branch `task/T-57-lobby-preview`, baseline** counts of all checks; screenshot the current ready page at 390 and 1440.
- [ ] **Step 2: Tests first** (`levelMeter.test.ts`, `session.test.ts` additions, `lobbyPreview.test.ts`). Red.
- [ ] **Step 3: `levelMeter.ts`** (pure): `rms(samples: Float32Array): number`, `smooth(prev, next, attack, release)`, `toBars(level, n)`.
- [ ] **Step 4: `useLobbyPreview`**: state machine `idle | asking | on | denied | none | error`, `toggleCamera`, `toggleMic`, cleanup of tracks and `AudioContext`; uses `classifyCameraError` for messages.
- [ ] **Step 5: `LobbyPreview.tsx` and CSS**: 16:9 rounded video box (mirror), name and avatar fallback when the camera is off, level bars next to the mic button, two round toggles with `aria-pressed` and visible labels, the same look as the room dock (`CameraButton`); at 390 px the box is full width.
- [ ] **Step 6: Wire into `ReadyScreen`** and carry the choice through `session.ts` into the room; Join stops the preview tracks first.
- [ ] **Step 7: Real browser run** at 390 and 1440 with Chrome fake devices (T-49 instruction 6), including permission blocked (use Chrome site settings), no device, toggle off and on, Join with camera on and with camera off.
- [ ] **Step 8: DESIGN.md section 12** gets "Ready page: camera and mic preview"; regression list; PR.

**Required tests (named):**
- `levelMeter.test.ts`: `rms_of_silence_is_zero`, `rms_of_full_scale_square_is_one`, `smooth_attacks_fast_and_releases_slow`, `toBars_clamps_and_counts`.
- `session.test.ts`: `join_info_round_trips_camera_and_mic_choice`, `missing_choice_defaults_to_camera_off_mic_on`.
- `lobbyPreview.test.ts` (hook with injected fake devices): `tracks_stop_on_unmount`, `tracks_stop_on_camera_off`, `denied_sets_denied_and_disables_toggle`, `no_device_sets_none`.
- `noRtcOutsideRooms.test.ts` addition: `ListenScreen.tsx` and `StageScreen.tsx` do not import `LobbyPreview` or `useLobbyPreview`.

**Acceptance (numbered; "check" says how to see it):**
1. The ready page shows my own video, mirrored, within 2 s of allowing the camera. Check: raise your right hand, it appears on the right side of the box.
2. The level meter moves with my voice and is flat in silence. Check: speak, then stay quiet.
3. Camera toggle and mic toggle work before joining and show their state in text and `aria-pressed`.
4. Join with camera on: my tile shows video in the room without pressing the camera button again. Join with camera off: it shows the avatar.
5. Join with mic off: the room starts with the mic not listening; the mic button still starts it.
6. After Join and after leaving the page, the camera light is off before the room opens its own stream (no two streams). Check: `__cameraDebug()` / the camera light.
7. Permission blocked and no device show a one-line note; Join still works.
8. 390 px and 1440 px: no overlap with the pipeline card or the Join button.

**Out of scope:** choosing between several cameras or mics, background blur, a speaker test sound, virtual backgrounds, changing the room's camera engine.

**Instructions for AI agents (read before touching anything):**
1. Read every file under "Read first" completely before writing code; read `AGENTS.md` and the "Global constraints" of this plan too.
2. Run every check yourself and paste the real output: `cd backend && python -m pytest -q && ruff check .` and `cd frontend && npm run lint && npm test && npm run build`. Never stub production code, never weaken, skip or delete an existing test, no `any`, `@ts-ignore` or `eslint-disable` to get green.
3. Open the UI in a real browser at **390 px and 1440 px** (`/room/demo?demo=1` and two real windows for anything multi-person) and exercise **each** acceptance check; Chrome fake devices are fine for cameras (see the T-49 instruction 6). Write `NOT TESTED: <what>, because <reason>` for anything you could not see; never tick a box you did not run.
4. Regression list, checked in the real UI before you open the PR: microphone (tap on, sentence cut, tap off), live captions, partial captions, translation, dubbing, camera tiles, stage page, `/listen` phones, reactions, keyboard shortcuts, the assistant card (a corner card on desktop: new panels must not overlap it at 1440 px or hide it at 390 px), recap.
5. **REQUIRED EVIDENCE in the PR (no evidence, no merge):** the pasted output of every check above; screenshots at 390 px and 1440 px of each acceptance check and of the regression screens you touched; a short screen recording (at least 20 s) of the feature working in a real browser; the list of `NOT TESTED` items.
6. A reviewer reproduces **one** acceptance check of their choice before merge. The task is **DONE only after the merge and after the author has watched it work** on `main` (AGENTS.md section 2).



### T-58: Raise hand and emoji reactions inside the room

**Goal:** the people in the room (not just the `/listen` phones) can raise a hand and send emoji reactions. A raised hand shows on that person's tile or avatar ring and in the people row for everyone, until they lower it; reactions float over the room the same way they do on the stage. It is the most Meet-like detail in the demo.

**Depends on:** T-44, T-50 (DONE). **Workstream:** D, C. **Owner:** unclaimed (claim as in `AGENTS.md` section 2). **Priority:** Must. Time box 1 to 2 hours for one person with an AI agent. **Independent** of T-57 to T-60 (the other three) and of all human tasks: it owns the files below, and shared files (`RoomScreen.tsx`, `ControlDock.tsx`, `protocol.py`, `main.py`, `protocol.ts`, `roomState.ts`) get only small, additive edits: whoever merges second merges `origin/main` and keeps both. Visible in the demo.

**Decisions (fixed):**
- Reactions and hand are **room participants' messages**: new client message `hand` `{ up: boolean }` and reuse of the existing `reaction` `{ emoji }` rules for participants (check how viewers send it in `backend/app/main.py` and `backend/app/audience.py`; same fixed emoji set from `backend/app/protocol.py` and `frontend/lib/reactions.ts`).
- New server message `hand` `{ participant_id, up }` relayed to everyone in the room (participants only, never to viewers or the stage, unless the stage already receives reactions: do not change that), and a `participants`-style snapshot field so a person who joins late sees who has a hand up.
- Validation: `up` must be a boolean; unknown emoji gets `bad_message`; rate limit `HAND_PER_MINUTE = 20` per connection and the existing reaction limiter for emoji (over the limit is dropped silently, as reactions are today). A raised hand clears when the person leaves.
- Raise hand is also a keyboard shortcut (`H`) following the rules of `roomShortcuts.ts` (never while typing or while a dialog is open).

**Files:** modify `backend/app/protocol.py`, `backend/app/main.py`, `backend/app/rooms.py` (hand set per room), `frontend/lib/protocol.ts`, `frontend/lib/roomState.ts`, `frontend/lib/useRoomSocket.ts` (send helpers), `frontend/lib/roomShortcuts.ts` (+ test), `frontend/components/Reactions.tsx` and `ReactionLayer.tsx` (reuse, extend minimally), `frontend/components/cinema/PeopleRow.tsx`, `frontend/components/cinema/VideoTile.tsx`, `frontend/components/cinema/ControlDock.tsx` (one new button, no layout rewrite), `docs/DESIGN.md` section 6 and 12; new `frontend/lib/hands.ts` (+ test), `backend/tests/test_ws_hand.py`.

**Read first (verify the names by opening them; if one moved, use the new name and say so in the PR):** `backend/app/protocol.py` (`ReactionMessage`, `ErrorCode`, the client message union), `backend/app/main.py` (the `reaction` branch near line 374 and `queue_reaction`), `backend/app/audience.py`, `backend/app/rooms.py`, `frontend/lib/protocol.ts`, `frontend/lib/roomState.ts` (the `reaction` case ignores audience counts today), `frontend/lib/reactions.ts`, `frontend/components/Reactions.tsx`, `ReactionLayer.tsx`, `frontend/components/RoomScreen.tsx`, `cinema/ControlDock.tsx`, `cinema/PeopleRow.tsx`, `cinema/VideoTile.tsx`, `frontend/lib/roomShortcuts.ts`, `ShortcutsModal.tsx`, `backend/tests/test_viewers.py` (how reactions are tested), `docs/DESIGN.md` sections 6 and 12.

**Steps:**
- [ ] **Step 1: Claim, branch `task/T-58-hand-reactions`, baseline** (all counts; screenshot the room at 390 and 1440).
- [ ] **Step 2: Backend tests first** (`test_ws_hand.py`, protocol tests). Red.
- [ ] **Step 3: Backend**: `HandMessage` (client) and `HandStatusMessage` (server), room hand set, relay to participants, late-join snapshot, clear on leave, rate limit, reaction from a participant accepted and fanned out to participants.
- [ ] **Step 4: Frontend state**: `hands.ts` (pure set toggle helpers), `roomState` handles `hand` and the snapshot; `protocol.ts` types.
- [ ] **Step 5: UI**: dock button "Raise hand" (aria-pressed) and a reactions popover (reuse `Reactions.tsx`); raised-hand badge on the tile and avatar ring, and in `PeopleRow`; floating reactions through `ReactionLayer`; shortcut `H` and a line in `ShortcutsModal`.
- [ ] **Step 6: Two real windows** (390 and 1440): A raises a hand, B sees it within 1 s; A lowers; late joiner sees it; reactions float in both; phone `/listen` and the stage are unchanged.
- [ ] **Step 7: DESIGN.md section 6** (every new message and field) and section 12; the docs-drift test of T-51 (`test_design_messages.py`, if merged) must pass; regression list; PR.

**Required tests (named):**
- `test_ws_hand.py`: `hand_up_is_relayed_to_other_participants`, `hand_down_clears_it`, `late_joiner_sees_raised_hands`, `hand_clears_when_person_leaves`, `non_boolean_up_is_bad_message`, `hand_rate_limit_drops_the_extra_ones`, `viewer_cannot_send_hand`, `unknown_emoji_from_participant_is_bad_message`, `participant_reaction_reaches_other_participants`.
- `hands.test.ts`: `toggle_adds_and_removes`, `leave_removes`, `order_is_stable`.
- `roomState.test.ts` additions: `hand_message_updates_state`, `snapshot_replaces_hands`.
- `roomShortcuts.test.ts` additions: `h_raises_hand`, `h_ignored_in_input_and_modal`.

**Acceptance (numbered; "check" says how to see it):**
1. Raising my hand shows a badge on my tile or ring for every other person within 1 s. Check: two windows.
2. Lowering it (button or `H` twice) removes the badge everywhere.
3. A person joining later sees the hands already up.
4. A person who leaves while a hand is up leaves no stale badge.
5. Reactions sent from the room appear floating in other participants' windows and do not break the stage or `/listen` pages.
6. Sending more than the limit does not crash anyone and does not spam the room. Check: the backend test and a held key in the browser.
7. `H` does nothing while typing in a field or with a dialog open; the shortcuts list shows it.
8. 390 px: the dock still fits (see `dockFit.ts`/test), the badge does not hide the name; 1440 px: no collision with the assistant corner card.

**Out of scope:** hand-raise queues, a moderator who lowers others' hands, sounds, custom emoji, chat (T-60), the participant list panel (T-59; the badge there is added by whoever merges second).

**Instructions for AI agents (read before touching anything):**
1. Read every file under "Read first" completely before writing code; read `AGENTS.md` and the "Global constraints" of this plan too.
2. Run every check yourself and paste the real output: `cd backend && python -m pytest -q && ruff check .` and `cd frontend && npm run lint && npm test && npm run build`. Never stub production code, never weaken, skip or delete an existing test, no `any`, `@ts-ignore` or `eslint-disable` to get green.
3. Open the UI in a real browser at **390 px and 1440 px** (`/room/demo?demo=1` and two real windows for anything multi-person) and exercise **each** acceptance check; Chrome fake devices are fine for cameras (see the T-49 instruction 6). Write `NOT TESTED: <what>, because <reason>` for anything you could not see; never tick a box you did not run.
4. Regression list, checked in the real UI before you open the PR: microphone (tap on, sentence cut, tap off), live captions, partial captions, translation, dubbing, camera tiles, stage page, `/listen` phones, reactions, keyboard shortcuts, the assistant card (a corner card on desktop: new panels must not overlap it at 1440 px or hide it at 390 px), recap.
5. **REQUIRED EVIDENCE in the PR (no evidence, no merge):** the pasted output of every check above; screenshots at 390 px and 1440 px of each acceptance check and of the regression screens you touched; a short screen recording (at least 20 s) of the feature working in a real browser; the list of `NOT TESTED` items.
6. A reviewer reproduces **one** acceptance check of their choice before merge. The task is **DONE only after the merge and after the author has watched it work** on `main` (AGENTS.md section 2).



### T-59: Participant list panel

**Goal:** a panel that lists everyone in the room: name, language, speaking now, microphone and camera state, and when they joined. It opens from the people count in the header or from a dock button, like the People panel of Meet or Teams, and works on a phone and on a desktop.

**Depends on:** T-50 (DONE). **Workstream:** D. **Owner:** unclaimed (claim as in `AGENTS.md` section 2). **Priority:** Should. Time box 1 to 2 hours for one person with an AI agent. **Independent** of T-57 to T-60 (the other three) and of all human tasks: it owns the files below, and shared files (`RoomScreen.tsx`, `ControlDock.tsx`, `protocol.py`, `main.py`, `protocol.ts`, `roomState.ts`) get only small, additive edits: whoever merges second merges `origin/main` and keeps both. Visible in the demo.

**Decisions (fixed):**
- Data comes from what the room already knows: `participants` (`ParticipantInfo`), the speaking ids (`useSpeakingIds`), camera ids (`useRoomCameraPeople`), mic state of self (from the hands-free mic state). Other people's microphone state is **not** sent today: show "speaking" only, and a mic icon only for yourself; do not invent a protocol message (that is why this task needs no backend change). If `joined_at` is not in `ParticipantInfo`, add it as an optional field (backend `rooms.py` + `protocol.py` + `protocol.ts`, one small additive change with a test) and say so in the PR.
- Desktop (min-width 1024): a right-side drawer 340 px wide that does not cover the caption stage controls and **leaves the assistant corner card visible** (the card moves up or the drawer ends above it: decide by looking at it in the browser). Phone: a bottom sheet with a handle, 70 vh max.
- Opening: the people count in the header (`RoomScreen.tsx` line with `PeopleIcon`) becomes a button; shortcut `P`; closes with Esc, the close button, or a click outside; focus moves into the panel and returns to the opener; counts as a modal layer in `roomShortcuts.ts` (other shortcuts are inert while it is open) only on the phone sheet; on desktop it is non-modal.

**Files:** new `frontend/components/cinema/PeoplePanel.tsx`, `frontend/lib/peoplePanel.ts` (+ test: sorting, labels, joined-time text), `frontend/app/people-panel.css` scoped under `.room`; modify `frontend/components/RoomScreen.tsx` (header count becomes a button, mount the panel), `frontend/lib/roomShortcuts.ts` (+ test), `ShortcutsModal.tsx`, `docs/DESIGN.md` section 12; optional additive `joined_at` as above.

**Read first (verify the names by opening them; if one moved, use the new name and say so in the PR):** `frontend/components/RoomScreen.tsx` (the header with the people count near line 260, layer handling), `frontend/components/cinema/PeopleRow.tsx`, `ControlDock.tsx`, `TranscriptDrawer.tsx` (an existing drawer to copy the open/close and focus rules from), `ShortcutsModal.tsx`, `EndDialog.tsx`, `frontend/components/AssistantPanel.tsx` and `frontend/lib/useAssistantCard.ts` (the corner card the panel must not collide with), `frontend/lib/people.ts`, `frontend/lib/speaking.ts`, `useSpeakingIds.ts`, `frontend/lib/protocol.ts` (`ParticipantInfo`), `frontend/lib/roomShortcuts.ts`, `backend/app/rooms.py`.

**Steps:**
- [ ] **Step 1: Claim, branch `task/T-59-people-panel`, baseline**, screenshots of the room at 390 and 1440 with 4 people in demo mode.
- [ ] **Step 2: Tests first** (`peoplePanel.test.ts`, shortcut tests). Red.
- [ ] **Step 3: Pure helpers**: order (you first, then speaking, then join order), row model, "joined 3 min ago" text from a clock input, language label from `languageLabel`.
- [ ] **Step 4: `PeoplePanel.tsx`**: rows with avatar (`SpeakerChip`/tint), name, language chip, speaking indicator (animated only when not reduced motion), camera icon when on, mic icon for yourself, joined time; empty and one-person states; `role="dialog"` on the phone sheet, `role="complementary"` on desktop, labelled.
- [ ] **Step 5: Wire**: the header count button, shortcut `P` (inert in inputs and other dialogs), Esc, focus return, layer order with the end dialog and shortcuts modal.
- [ ] **Step 6: Real browser** at 390 and 1440 with three windows (fake cameras): joins and leaves update the list live, speaking dot follows speech, assistant card and drawer do not overlap.
- [ ] **Step 7: DESIGN.md section 12**, regression list, PR.

**Required tests (named):**
- `peoplePanel.test.ts`: `you_are_first_then_speaking_then_join_order`, `joined_text_minutes_and_just_now`, `language_label_per_person`, `camera_state_from_ids`, `empty_room_shows_only_you`.
- `roomShortcuts.test.ts` additions: `p_opens_panel`, `p_ignored_in_input_and_modal`, `escape_closes_panel_before_other_layers`.
- If `joined_at` is added: `test_rooms.py::test_joined_at_is_set_once_and_is_monotonic` and a `protocol` round-trip test.

**Acceptance (numbered; "check" says how to see it):**
1. Clicking the people count in the header (or pressing `P`) opens the panel; Esc, the close button and outside click close it.
2. It lists every person with name, language, camera state; yourself is marked "You".
3. Someone joining or leaving updates the list within 1 s, in both windows.
4. The speaking indicator follows who is speaking now.
5. Keyboard: Tab stays inside the phone sheet, focus returns to the opener on close, `P` is ignored while typing.
6. 390 px: bottom sheet, nothing hidden under the dock; 1440 px: drawer does not cover captions' controls and the assistant corner card stays visible.
7. Screen reader names: panel and rows have accessible names (check with the accessibility tree).

**Out of scope:** muting or removing other people, a host role, per-person volume, search, showing other people's microphone state (needs a protocol change).

**Instructions for AI agents (read before touching anything):**
1. Read every file under "Read first" completely before writing code; read `AGENTS.md` and the "Global constraints" of this plan too.
2. Run every check yourself and paste the real output: `cd backend && python -m pytest -q && ruff check .` and `cd frontend && npm run lint && npm test && npm run build`. Never stub production code, never weaken, skip or delete an existing test, no `any`, `@ts-ignore` or `eslint-disable` to get green.
3. Open the UI in a real browser at **390 px and 1440 px** (`/room/demo?demo=1` and two real windows for anything multi-person) and exercise **each** acceptance check; Chrome fake devices are fine for cameras (see the T-49 instruction 6). Write `NOT TESTED: <what>, because <reason>` for anything you could not see; never tick a box you did not run.
4. Regression list, checked in the real UI before you open the PR: microphone (tap on, sentence cut, tap off), live captions, partial captions, translation, dubbing, camera tiles, stage page, `/listen` phones, reactions, keyboard shortcuts, the assistant card (a corner card on desktop: new panels must not overlap it at 1440 px or hide it at 390 px), recap.
5. **REQUIRED EVIDENCE in the PR (no evidence, no merge):** the pasted output of every check above; screenshots at 390 px and 1440 px of each acceptance check and of the regression screens you touched; a short screen recording (at least 20 s) of the feature working in a real browser; the list of `NOT TESTED` items.
6. A reviewer reproduces **one** acceptance check of their choice before merge. The task is **DONE only after the merge and after the author has watched it work** on `main` (AGENTS.md section 2).



### T-60: Translated text chat

**Goal:** a chat panel in the room. A person types a message in their own language and every reader sees it in their own language, translated by the server with the same translator as the captions; tapping a message shows the original. Chat lines also appear in the transcript and the recap. It shows the translation engine off the microphone and it is easy to demo.

**Depends on:** T-37, T-06 (DONE). **Workstream:** D, C. **Owner:** unclaimed (claim as in `AGENTS.md` section 2). **Priority:** Should. Time box 1 to 2 hours for one person with an AI agent. **Independent** of T-57 to T-60 (the other three) and of all human tasks: it owns the files below, and shared files (`RoomScreen.tsx`, `ControlDock.tsx`, `protocol.py`, `main.py`, `protocol.ts`, `roomState.ts`) get only small, additive edits: whoever merges second merges `origin/main` and keeps both. Visible in the demo.

**Decisions (fixed):**
- New client message `chat` `{ text }` (1 to 500 characters after trimming, no control characters) and new server message `chat` `{ id, participant_id, name, source_language, original, text, target_language, translated }`: the server translates per **reader**, so each reader gets their own copy (text is in the reader's language; if the reader's language equals the source, `text == original`).
- Translation uses `translate.get_translator(settings)` exactly like `pipeline.process_utterance` (Gemini first, NLLB fallback, mock in tests); one call per distinct target language in the room, run concurrently, with the same timeout and failure rule as captions: on failure the reader gets the original with `translated: false`. No new translator code.
- Rate limit `CHAT_PER_MINUTE = 20` per connection (extra messages are dropped and the sender gets a new `error` code `chat_limit`, shown as a calm note), `MAX_CHAT_HISTORY = 200` per room (older dropped), history sent to a late joiner translated to their language.
- Transcript and recap: chat lines are stored in the room transcript tagged `kind: "chat"` and appear in the transcript download, `.srt`/`.vtt` excluded (they have no timing), and the summary prompt sees them. Audience phones and the stage never receive chat.
- Chat never touches the microphone, captions, dubbing or the assistant.

**Files:** modify `backend/app/protocol.py`, `main.py`, `rooms.py` (history), `transcript_export.py` (text format only), `summary.py` (include chat), `frontend/lib/protocol.ts`, `roomState.ts`, `useRoomSocket.ts` (send), `RoomScreen.tsx`, `ControlDock.tsx` (one button), `roomShortcuts.ts` (+ test: `C`), `ShortcutsModal.tsx`, `docs/DESIGN.md` sections 6, 7, 10, 12; new `backend/app/chat.py` (validation, limiter, fan-out), `backend/tests/test_chat.py`, `frontend/components/cinema/ChatPanel.tsx`, `frontend/lib/chat.ts` (+ test), `frontend/app/chat.css` scoped under `.room`.

**Read first (verify the names by opening them; if one moved, use the new name and say so in the PR):** `backend/app/pipeline.py` (how a translation is fanned out per reader language), `backend/app/translate.py` (`Translator`, `FallbackTranslator`, `GeminiTranslator`, `get_translator`), `backend/app/protocol.py`, `backend/app/main.py`, `backend/app/rooms.py`, `backend/app/transcript_export.py`, `backend/app/summary.py`, `backend/app/config.py`, `backend/tests/test_pipeline.py` and `test_translate.py` (fake translators), `frontend/lib/protocol.ts`, `roomState.ts`, `frontend/components/RoomScreen.tsx`, `cinema/TranscriptDrawer.tsx` (copy the drawer behaviour), `AssistantPanel.tsx` and `useAssistantCard.ts` (corner card: the chat panel must not collide with it), `frontend/lib/roomShortcuts.ts`, `docs/DESIGN.md` sections 6, 7, 10, 12.

**Steps:**
- [ ] **Step 1: Claim, branch `task/T-60-translated-chat`, baseline**, screenshots at 390 and 1440.
- [ ] **Step 2: Backend tests first** (`test_chat.py`). Red.
- [ ] **Step 3: `chat.py` and wiring**: validate, rate limit, history, per-language translation with the existing translator (concurrent, timeout), per-reader fan-out, late-join history, transcript and summary inclusion; `config.py` + `.env.example` for `CHAT_PER_MINUTE` and `MAX_CHAT_HISTORY` (documented in DESIGN.md section 10).
- [ ] **Step 4: Frontend state and protocol**: `chat.ts` (append, cap, group by sender), `roomState` handles `chat` and history.
- [ ] **Step 5: `ChatPanel.tsx`**: message list (translated text, small sender name and language chip), tap shows the original under it, input with Enter to send and Shift+Enter newline, character counter near the limit, unread dot on the dock button, panel opens from the dock or `C`; desktop right drawer that leaves the assistant corner card visible, phone bottom sheet; input never triggers room shortcuts.
- [ ] **Step 6: Real browser, two or three windows** with different languages (tr, en, de), real or mock translator: message in Turkish appears in English and German, original on tap, history for a late joiner, rate limit note, download transcript contains the chat lines, recap mentions them.
- [ ] **Step 7: DESIGN.md**, regression list, PR.

**Required tests (named):**
- `test_chat.py`: `message_is_translated_for_each_reader_language`, `same_language_reader_gets_original`, `translation_failure_falls_back_to_original`, `one_translator_call_per_target_language`, `empty_or_too_long_text_is_bad_message`, `rate_limit_is_enforced`, `history_is_capped`, `late_joiner_gets_history_in_own_language`, `viewers_and_stage_never_receive_chat`, `chat_is_in_transcript_download`, `chat_is_not_in_srt_or_vtt`, `summary_input_includes_chat`.
- `chat.test.ts`: `append_caps_history`, `groups_consecutive_messages_by_sender`, `original_toggle_is_per_message`.
- `roomShortcuts.test.ts` additions: `c_opens_chat`, `c_ignored_in_input_and_modal`.
- `protocol.test.ts` additions for the new message shapes.

**Acceptance (numbered; "check" says how to see it):**
1. A Turkish message typed in window A appears in window B (English) and C (German) in their language within 3 s with the real translator, instantly with mock. Check: three windows.
2. Tapping a message shows the original text; tapping again hides it.
3. Same-language readers see the text unchanged and no translation call is made for them (backend test).
4. A translator failure shows the original with a small "not translated" note, never an empty message.
5. A late joiner sees the history in their own language.
6. The transcript download contains the chat lines with sender and time; `.srt` and `.vtt` do not; the recap summary can mention them.
7. Typing in the input never triggers shortcuts or the microphone; sending 21 messages in a minute shows the rate-limit note.
8. 390 px and 1440 px: the panel does not overlap the assistant corner card or the dock; audience phones and the stage never show or load chat.

**Out of scope:** attachments, emoji picker, markdown, editing or deleting messages, private messages, read receipts, text-to-speech of chat, chat on `/listen` phones.

**Instructions for AI agents (read before touching anything):**
1. Read every file under "Read first" completely before writing code; read `AGENTS.md` and the "Global constraints" of this plan too.
2. Run every check yourself and paste the real output: `cd backend && python -m pytest -q && ruff check .` and `cd frontend && npm run lint && npm test && npm run build`. Never stub production code, never weaken, skip or delete an existing test, no `any`, `@ts-ignore` or `eslint-disable` to get green.
3. Open the UI in a real browser at **390 px and 1440 px** (`/room/demo?demo=1` and two real windows for anything multi-person) and exercise **each** acceptance check; Chrome fake devices are fine for cameras (see the T-49 instruction 6). Write `NOT TESTED: <what>, because <reason>` for anything you could not see; never tick a box you did not run.
4. Regression list, checked in the real UI before you open the PR: microphone (tap on, sentence cut, tap off), live captions, partial captions, translation, dubbing, camera tiles, stage page, `/listen` phones, reactions, keyboard shortcuts, the assistant card (a corner card on desktop: new panels must not overlap it at 1440 px or hide it at 390 px), recap.
5. **REQUIRED EVIDENCE in the PR (no evidence, no merge):** the pasted output of every check above; screenshots at 390 px and 1440 px of each acceptance check and of the regression screens you touched; a short screen recording (at least 20 s) of the feature working in a real browser; the list of `NOT TESTED` items.
6. A reviewer reproduces **one** acceptance check of their choice before merge. The task is **DONE only after the merge and after the author has watched it work** on `main` (AGENTS.md section 2).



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

