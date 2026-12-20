# Submission checklist (SENG 481, Team 25, due 2026-12-18)

Written 2026-12-17 on branch `submission-hardening-2026-12-17`, on top of PR #47 (`ui-polish-2026-12-17`).

Status note (2026-12-18): the final report is [report/REPORT.md](report/REPORT.md) (PDF: [report/report.pdf](report/report.pdf)) and the README was rewritten for graders. The rows below are a snapshot of 2026-12-17; some (T-41 and T-46 status, final report, slides) have since been resolved. Real keys were tested on 2026-12-18: ElevenLabs dubbing end to end through the real backend (6 dubbed clips, two distinct voices, caption about 0.75 s, dub about 1.3 s) and Gemini (`gemini-3.1-flash-lite`, PR #66): summary in tr and en in about 6 to 7 s, live notes about 4 s, assistant answers 3 to 4 s, with an extractive fallback on quota errors. Rows 4, 5 and 8 below predate this; these are single runs, not a benchmark.

**Read this first.** The instructor's written grading rubric is not in the repo, and `docs/PLAN.md` still lists "Grading deliverables" as OPEN. The requirements below are therefore the ones the repo itself states: the assigned topic ("P01 | Voice translation assistant, this will be a meeting assistant", `README.md`), the course angle ("a small, honest evaluation in one table and one slide", `docs/PLAN.md` Phase 4), and the goals of `docs/DESIGN.md`. If the course page names other deliverables (report format, slide count, video), add them to the table at the end. Status words: **Done** (built and checked), **Partly** (built, one named gap), **Open** (not done), **Unknown** (cannot be checked from the repo).

## 1. What the topic asks for, and what the repo delivers

| # | Requirement (source) | Status | Evidence | Gap |
| --- | --- | --- | --- | --- |
| 1 | A meeting assistant where each person speaks their own language and reads live subtitles in theirs (README, DESIGN section 1) | Done | `docs/FINAL-CHECK.md`: 3 languages (tr, en, de), 4 runs, 15 utterances each, 0 timeouts; main app is `backend/app/pipeline.py` and `frontend/` | Real microphone and real room noise were never tested (FINAL-CHECK "Not tested") |
| 2 | Speech to text with a generative or open model (Whisper) | Done | `backend/app/stt.py` (faster-whisper `small`); WER measured in `docs/EVALUATION.md` | WER set is 20 synthetic text-to-speech clips, no human voices (see 4) |
| 3 | Translation with an open model (NLLB-200) | Done | `backend/app/translate.py` (CTranslate2 int8, transformers fallback); BLEU tr->en 46.22, en->tr 32.0 on 30 sentences | 30 sentences only; the report says so |
| 4 | Summary and action items at the end of the meeting | Partly | `backend/app/summary.py`: Gemini with an extractive fallback; tested offline and with a failing key | The real Gemini path was never run with a valid key |
| 5 | Optional read-aloud of translations | Partly | `backend/app/tts.py` (ElevenLabs, mock backend), dubbing voices per speaker (T-45) | Real ElevenLabs audio never heard; no key exists on any team machine |
| 6 | Transcript download | Done | `GET /rooms/{id}/transcript`, tested in `backend/tests/test_transcript_*.py` | none |
| 7 | Several devices and a large audience (stage, QR, reactions: T-39, T-40, T-44) | Partly | `docs/MULTI-DEVICE.md`: Windows laptop plus iPhone over Cloudflare tunnels with mock models | Not tried with real models and many phones; the 80-phone case is only unit tested (`test_viewers.py`) |
| 8 | Live AI assistant panel (T-41) | Partly | PR #46 merged; `backend/app/assistant.py`, 20 tests | `docs/PLAN.md` still says T-41 IN PROGRESS (Zerda). Real Gemini not tried; without a key the panel says it needs one |

## 2. Evaluation (the course angle)

| # | Item | Status | Evidence | Gap |
| --- | --- | --- | --- | --- |
| 9 | WER per Whisper size and language | Partly | `backend/eval/results/wer.csv`; base 23.3 / 10.5 %, small 15.6 / 11.4 % (tr / en) | T-26 Definition of done asks for human recordings from at least 4 teammates; only synthetic clips exist. `docs/EVALUATION.md` says "indicative, not final" |
| 10 | BLEU | Done | `backend/eval/results/bleu.csv` | BLEU run machine not recorded |
| 11 | Latency against the 3 s target | Done | `docs/EVALUATION.md`: p50 1449 ms (small), 60 utterances, plus the T-32 before/after table | Measured on a busy Mac; `docs/FINAL-CHECK.md` says T-22 measured a 4.3 s median on the team demo laptop (Windows, i7, 16 GB), above the 3 s target. Rerun on the demo laptop if time allows |
| 12 | Honest limitations | Done | README, `docs/DEMO.md` slide 7, FINAL-CHECK "Not tested" | none |

## 3. Code and repository quality

| # | Item | Status | Evidence | Gap |
| --- | --- | --- | --- | --- |
| 13 | Backend tests | Done | `cd backend && python -m pytest -q`: 309 passed, 5 skipped (the real-model tests need `RUN_SLOW=1`) | none |
| 14 | Backend lint | Done | `ruff check .` clean | none |
| 15 | Frontend tests, lint, build | Done | CI on PR #47: backend, commits, frontend all pass; PR #47 report: 29 files, 242 tests, build passed | Not rerun in this branch; this branch changes backend files only |
| 16 | CI | Done | `.github/workflows/ci.yml`, commit message check runs on every PR | none |
| 17 | Commit history shows who did what | Partly | Commit messages follow the `T-xx:` / `fix:` rule with bodies | Two commits on #47 have messages that do not describe their diff (`2767373`); the PR body should say so. History is not rewritten |
| 18 | No secrets or recordings in git | Done | `.env` ignored, `.env.example` lists names only; no audio recording is tracked (`backend/eval/data/wer` holds only `references.csv`; the only tracked audio is the silence test fixture) | The synthetic WER clips are not in the repo, so the WER table cannot be reproduced from a fresh clone; human voice clips, once recorded, stay in the team drive |
| 19 | Third-party notices | Done | `THIRD_PARTY_NOTICES.md` | none |

## 4. Documents, slides and demo

| # | Item | Status | Evidence | Gap |
| --- | --- | --- | --- | --- |
| 20 | README with setup from zero | Done | Verified from a fresh clone in `docs/FINAL-CHECK.md` | none |
| 21 | Final report | Unknown | `docs/EVALUATION.md` is the technical report; no course report template in the repo | Ask or check the course page: a PDF or Word report may be required |
| 22 | Slides | Open | `docs/DEMO.md` has an 8-slide outline only; presenter column is blank | No slide file exists in the repo. The evaluation slide waits for the human-voice WER. (The vault rule for course projects asks for a cinematic deck, not a plain PPTX.) |
| 23 | Demo script | Done | `docs/DEMO.md` sections "Demo script" and "If something fails" | The script names screens and buttons; labels re-checked against the code of PR #47 on 2026-12-17 (Live, Leave, End for everyone); re-read once more if #48 is chosen |
| 24 | Rehearsals | Open | Rehearsal table in `docs/DEMO.md` is empty (`____`) | Two timed runs with the demo laptop were never done |
| 25 | Backup recordings | Partly | 67 s offline UI recording exists, outside git | The real-model recording is "still to make" |
| 26 | Trailer (T-46) | Partly | `term-projects/seng481-trailer/out/trailer.mp4` exists | PLAN row still IN PROGRESS and the trailer is not linked from `docs/DEMO.md` |
| 27 | Who presents, due date, team drive folder | Open | `docs/PLAN.md` "Open items" | Team decision. Due date: 2026-12-18 (from the owner, not from the course page) |

## 5. Stale text to fix before anyone reads the repo

These do not break the app; they would confuse a grader or a teammate.

- Fixed on 2026-12-17: `docs/DEMO.md` slide 6 said the evaluation report was "PR #22, not on main yet"; it now says merged.
- `docs/PLAN.md` progress table: T-41 shows IN PROGRESS although PR #46 merged; T-46 IN PROGRESS. Per `AGENTS.md` only the row owner edits the table, directly on `main`, so this is not changed here.
- Fixed on 2026-12-17: `docs/FINAL-CHECK.md` and `docs/MVP-CHECK.md` describe a hold-to-talk button. Both stay dated records, now with a note at the top that the app has been hands-free since T-35.
- Retaken on 2026-12-17 (commit 162a0b9): `room-desktop.png`, `room-phone.png`, `recap-desktop.png` and `join-desktop.png` now show the PR #47 UI. `docs/screenshots/highlights-live.gif` was not regenerated. If PR #48 is chosen instead of #47, or #47 changes again, retake the four PNGs after the final UI is merged.

## 6. Before the demo (cannot be done by a script)

1. Real microphone run on the demo laptop, Chrome permission prompt included (no test has used one).
2. One run with a valid Gemini key and one with an ElevenLabs key, or the slides say plainly that both are untested.
3. Record at least 20 human clips (4 teammates) and rerun `python -m eval.run_wer --models base small`; replace the synthetic numbers on the evaluation slide.
4. Keep the sentence "Bütçe" out of the demo: Whisper `small` hears it as "Büyükçe" in every run.
5. Use a new room name for every run and rehearsal (a finished room refuses new joins).

## 7. What this branch changed (backend hardening)

See the pull request for this branch. Short list: names with control characters are refused (a line break in a name could forge transcript lines); a transcript entry always stays on one line; live-assistant notes accept a single decision string; German "Sendung" is no longer an action item; `MODEL_CONCURRENCY=0` is refused at start-up. Tests: `backend/tests/test_hardening.py`.

Known and left as is: an utterance that is still being transcribed when someone presses End meeting is added to the transcript and shown after the meeting-ended message, but is not in the summary. It is rare (the End button needs two taps) and the transcript stays complete.
