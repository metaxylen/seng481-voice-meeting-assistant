# Final integration check (T-30)

> **Note (2026-12-17):** this record was written on 2026-12-12, when the microphone was a hold-to-talk button; the "push-to-talk button" below means that old control. Since T-35 (2026-12-15) the microphone is hands-free (one tap, sentences are cut after a pause), and the home page hero was redesigned in T-36, so the "Hold to talk" copy found in "Bugs found" no longer exists. The results below are not re-measured.

Date: 2026-12-12. Result: the demo scenario of `docs/DESIGN.md` section 2 works end to end with the real models, three times in a row, with three languages. Three bugs were found and fixed (section "Bugs found"). Two keyed services could not be tested (section "Not tested").

## Setup

| Item | Value |
| --- | --- |
| Machine | Apple M4 Pro, 24 GB RAM, macOS 27.2.1, CPU only. Other work ran on the machine during the check (load average 3.7 to 5.5), so the timings are realistic for a busy laptop, not a clean benchmark. |
| Fresh clone | `git clone` into a new folder, then `README.md` Quick start from zero (see "README from zero") |
| Python | 3.11.17 (virtual environment created with `uv venv --python 3.11`), `pip install -r requirements-dev.txt -r requirements-models.txt` |
| Speech-to-text | faster-whisper 1.2.1, model `small`, `cpu`, `int8` |
| Translation | `facebook/nllb-200-distilled-600M` on `cpu` (transformers 5.27.1, torch 2.15.0) |
| Config | `MOCK_MODELS=0`, `SUPPORTED_LANGUAGES=tr,en,de`, `MODEL_CONCURRENCY=1`, no ElevenLabs key, no Gemini key (except the failure test in run 4), backend on port 8160, frontend `npm run dev` on port 3160 (the default ports were busy) |
| Browsers | Chromium 159 (Chrome for Testing) in two isolated contexts, WebKit in a third (Playwright 1.66). Isolated contexts behave like a normal and a private window; WebKit is the "second browser" and is the engine behind Safari. |
| Participants | Serenay (`tr`, Chromium), Doruk (`en`, Chromium second context), Dieter (`de`, WebKit) |

## How the audio was produced (read this first)

Nobody spoke into a microphone. The speech is macOS text-to-speech rendered to 16 kHz mono WAV files with `say` (voice `Yelda` for Turkish, `Samantha` for English, `Anna` for German). In every browser `MediaDevices.prototype.getUserMedia` is replaced by a stub that plays the WAV of the current sentence through an `AudioContext` into a `MediaStreamAudioDestinationNode` and returns that stream. The push-to-talk button is then pressed and released with real mouse events (hold time = sentence length plus 0.9 s).

Everything after the stream is the real application: the app's own `useRecorder` and `MediaRecorder`, base64 encoding, the WebSocket, `process_utterance`, faster-whisper, NLLB, the fan-out to the other two windows, the transcript endpoint and the end-of-meeting screen. The numbers come from the real WebSocket frames (`timings_ms` of the `translation` message) and from the DOM of every window (the text a participant actually sees). The harness lives outside the repo (it needs Playwright, which the repo does not use).

This tests the pipeline, not human speech: text-to-speech audio is clean, so recognition is better than with a real voice in a noisy room. Chrome's real permission prompt and a real microphone were not exercised. The `getUserMedia` stub is also why WebKit needed the prototype patch (WebKit ignores an override on the `navigator.mediaDevices` object); the first attempt, where the German speaker never sent anything, was a harness problem and not an app bug.

## Scenario runs

Each run: three windows join a new room, 15 utterances in a conversation (6 Turkish, 6 English, 3 German, interleaved), End meeting, summary on all three screens, transcript download through the page's link in all three languages, and a fourth browser trying to join the ended room. A warm-up sentence was **not** sent first: the first row of each run is the slow first utterance on purpose.

| Run | Room | Result | STT exact | First utterance total | Later utterances: median / max total | Summary visible after End meeting | Transcript downloads |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `demo-1` | pass, 0 timeouts | 14 of 15 | 13.9 s | 1.62 s / 3.09 s | 81 ms | 3 of 3 (tr, en, de) |
| 2 | `demo-2` | pass, 0 timeouts | 14 of 15 | 7.0 s | 1.67 s / 6.39 s | 106 ms | 3 of 3 |
| 3 | `demo-3` | pass, 0 timeouts | 14 of 15 | 14.3 s | 1.54 s / 1.73 s | 84 ms | 3 of 3 |
| 4 | `demo-4` | pass, 0 timeouts (read-aloud mock, Safari-style MP4, failing Gemini key; see below) | 14 of 15 | 7.2 s | 2.08 s / 5.95 s | 833 ms | 3 of 3 |

- Run 1 and run 3 started on a freshly started backend, so their first row includes loading both models from the local cache (14 s). The target in `docs/DESIGN.md` section 9 is about 3 s: it is met for every utterance after the first except a few slow ones that coincided with other work on the machine (runs 2 and 4, up to 6.4 s). The T-15 run measured a median of 10.1 s on a loaded laptop; this run measured 1.6 s. A clean benchmark is still T-28's job.
- "STT exact" counts Whisper output equal to the sentence said, ignoring case and punctuation. The one miss is the same in every run: "Bütçe" is heard as "Büyükçe" and then translated as "the big deal" (same error as T-15, so it is stable, not random). **Keep that sentence out of the demo script (T-31).**
- Every utterance reached both other windows in their own language (the DOM text equals the `translation` message text in every row), and the speaker saw their own transcript. The three languages worked in every direction, including German as the spoken language (open item of T-22, now closed).
- No `error` message was received in any run. The only browser console messages are a "WebSocket closed before the connection is established" warning on page load (most likely the dev server mounting the page twice) and, in WebKit, "download attribute ignored because the href has a different origin" (the file still downloads because the server sends `Content-Disposition: attachment`).
- Late join: a fourth browser entering a room whose meeting ended sees "This meeting has ended. Use a new room name for a new meeting." under the room field (screenshot `demo-N-late-join-desktop.png`).
- Transcript files: each language's file has one line per utterance in that language (15 lines), speaker names, `HH:MM:SS` times. The file name is `transcript-<room>-<lang>.txt`.

### Run 1 in full

Latency columns come from the `translation` message (`timings_ms`), `total` is server receive to send for all target languages.

| # | Speaker (lang) | Said | Whisper heard | Other windows saw | Total ms | stt / translate ms |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Serenay (tr) | Günaydın, toplantıyı başlatalım. | Günaydın, toplantıyı başlatalım. | (en) Good morning, let's get this meeting started. / (de) Morgen, wir beginnen das Treffen. | 13939 | 2996 / 10942 |
| 2 | Doruk (en) | Sure, I can take the first topic. | Sure, I can take the first topic. | (tr) Tabii ki, ilk konuyu ben alabilirim. / (de) Natürlich kann ich das erste Thema nehmen. | 1473 | 1071 / 400 |
| 3 | Serenay (tr) | Bu hafta raporu bitirmemiz gerekiyor. | Bu hafta raporu bitirmemiz gerekiyor. | (en) We need to finish the report this week. / (de) Wir müssen diesen Bericht in der Woche fertig machen. | 1504 | 1082 / 422 |
| 4 | Doruk (en) | The new design is ready for review. | The new design is ready for review. | (tr) Yeni tasarım gözden geçirilmeye hazır. / (de) Das neue Design ist zur Überprüfung bereit. | 1372 | 985 / 386 |
| 5 | Dieter (de) | Guten Morgen, ich habe den Bericht gelesen. | Guten Morgen, ich habe den Bericht gelesen. | (tr) Günaydın. Raporu okudum. / (en) Good morning, I read the report. | 1457 | 1062 / 395 |
| 6 | Serenay (tr) | Sunumu yarın sabah dokuzda yapacağız. | sunumu yarın sabah dokuzda yapacağız. | (en) We'll have the presentation tomorrow at 9:00. / (de) Wir machen die Vorstellung morgen um 9:00. | 1602 | 1089 / 512 |
| 7 | Doruk (en) | Can we move the deadline to next Monday? | Can we move the deadline to next Monday? | (tr) Son tarihini gelecek Pazartesiye taşıyabilir miyiz? / (de) Können wir die Frist auf den nächsten Montag verschieben? | 2480 | 1105 / 1374 |
| 8 | Serenay (tr) | Bütçe konusunda herkesin fikrini almak istiyorum. | Büyükçe konusunda herkesin fikrini almak istiyorum. | (en) I want to get everyone's opinion on the big deal. / (de) Ich will die Meinung von allen darüber hören. | 2414 | 1212 / 1201 |
| 9 | Doruk (en) | I will send the slides after the meeting. | I will send the slides after the meeting. | (tr) Toplantıdan sonra slaytları göndereceğim. / (de) Ich schicke die Diagramme nach dem Treffen. | 3085 | 1120 / 1965 |
| 10 | Dieter (de) | Wir brauchen mehr Zeit für die Tests. | Wir brauchen mehr Zeit für die Tests. | (tr) Testlere daha fazla zaman lazım. / (en) We need more time for the tests. | 1422 | 1019 / 403 |
| 11 | Serenay (tr) | Bir sonraki toplantıyı cuma günü yapalım. | Bir sonraki toplantıyı cuma günü yapalım. | (en) Let's have the next meeting on Friday. / (de) Lasst uns das nächste Treffen am Freitag haben. | 1637 | 1119 / 517 |
| 12 | Doruk (en) | Please update the budget table before Friday. | Please update the budget table before Friday. | (tr) Lütfen cuma günü öncesinde bütçe tablosunu güncelleyin. / (de) Bitte aktualisieren Sie die Haushaltsplanung vor Freitag. | 1653 | 990 / 663 |
| 13 | Serenay (tr) | Teşekkürler, herkesin katkısı için çok sağ olun. | Teşekkürler, herkesin katkısı için çok sağ olun. | (en) Thank you, thank you so much for everyone's input. / (de) Danke, vielen Dank für den Beitrag. | 1531 | 1103 / 427 |
| 14 | Doruk (en) | Thank you everyone, that was a useful discussion. | Thank you everyone, that was a useful discussion. | (tr) Teşekkürler, yararlı bir tartışma oldu. / (de) Danke, das war eine nützliche Diskussion. | 1668 | 1130 / 537 |
| 15 | Dieter (de) | Ich schicke Ihnen die Zahlen morgen früh. | Ich schicke ihnen die Zahlen morgen früh. | (tr) Sayıları yarın sabah göndereceğim. / (en) I'll send you the numbers in the morning. | 1674 | 1061 / 612 |

Translation slips worth knowing before the demo: "slides" became "Diagramme" (charts) in German in row 9 of every run; the Turkish "dokuzda" is shown as "9:00" in English and German; the meaning is right every time.

## End of meeting, summary and fallback (step 4)

- Pressing End meeting (two taps) switched all three screens to the "Meeting ended" panel with the recap numbers (length, 15 utterances, 98 words, 3 people), the summary in each participant's own language and the action items, then "Download transcript" and "Leave".
- No Gemini key exists on this machine, so runs 1 to 3 are the offline fallback by themselves: every summary came back with `backend: extractive` and the screen shows the label "Basic summary (no AI key)".
- Run 4 started the backend with `GEMINI_API_KEY=invalid-test-key` and a dead proxy (`HTTPS_PROXY=http://127.0.0.1:9`, so nothing left the machine). The Gemini call failed, the log shows "Gemini summary failed, using the extractive summary", and all three screens still got an extractive summary after 833 ms. The real Gemini path (a valid key) is **not tested**.

## Read-aloud and Safari-style audio (run 4)

- Read-aloud: `TTS_BACKEND=mock`, Doruk joined with "Read translations aloud" ticked. He received 9 `tts_audio` messages: one for each of the 9 lines spoken by someone else (6 Turkish and 3 German); his own 6 lines get none, as designed. The mock sends fake bytes that a browser cannot play, so the sound itself and the "Read aloud unavailable" toast were not verified here. Real ElevenLabs audio is **not tested** (no key).
- Safari recording format: in run 4 the WebKit participant was made to offer only `audio/mp4` (as real Safari does), so the app recorded `audio/mp4; codecs=mp4a.40.2`. faster-whisper decoded it and all three German sentences were recognised word for word. This closes the "Safari MP4 recording" gap listed in `docs/MVP-CHECK.md`. The other participants recorded `audio/webm;codecs=opus`.
- Run 4's transcript starts with one extra line (the first sentence twice). That is my first, crashed attempt in the same room: a room that has lines is kept after everyone leaves (so the transcript survives a reconnect), and the retry joined it. Use a new room name for every run, as the plan says.

## README from zero (step 1)

The fresh clone was set up by following `README.md` Quick start. Places where it did not work as written:

| Where | What happened | What was done |
| --- | --- | --- |
| `.env.example`, "Frontend" block | It says to put the two `NEXT_PUBLIC_BACKEND_*` values in `frontend/.env.local`, "see `frontend/.env.local.example`". That file did not exist: `frontend/.gitignore` ignores every `.env*` file, so it could never have been committed. A teammate whose backend is not on port 8000 had no example to copy. | Added `frontend/.env.local.example` and un-ignored it. |
| `README.md` Quick start | Uses ports 8000 and 3000 only. On this Mac both were busy and the README does not say what to change. | One troubleshooting line added to the README (backend port, `ALLOWED_ORIGINS`, `.env.local`). |
| `python3.11` | Not installed here (only 3.14). The README's prerequisite table covers it (`brew install python@3.11`), so this is not a README fault; the venv was made with `uv venv --python 3.11` instead. | none |
| Home page copy | The hero text says "Hold to talk in Turkish or English" although the join form also offers Deutsch. | Not fixed on 2026-12-12 (copy decision for the team). Gone since the home page redesign (T-36): the hero now reads "Speak your language. Read theirs." |

## Bugs found

| # | Bug | Evidence | Fix |
| --- | --- | --- | --- |
| 1 | German action items used the English keyword list, in which "will" matches the German "Ich will ..." (want). Result: the German summary listed "Ich will die Meinung von allen darüber hören" as an action item and missed "Wir müssen ...", "Ich schicke ...". | Run 1 and 2: German participant's `summary` message. Run 3 (after the fix): five correct German action items. | `backend/app/summary.py`: German keyword list; `tests/test_summary.py`: two new tests, and the old fallback test now uses French. Commit "T-30: use German keywords for extractive action items". |
| 2 | Backend tests read the developer's `backend/.env`. With the file the README tells everyone to create, `test_cors_header_for_allowed_origin` failed (the `.env` changed `ALLOWED_ORIGINS`). A teammate would see a red suite for no code reason. | First full run of the suite after the scenario runs: 1 failed, 162 passed. | `backend/tests/conftest.py` turns the env file off for every test; `tests/test_config.py` has a test that a `.env` in the working folder is ignored. Commit "T-30: keep backend/.env out of the test run". |
| 3 | `frontend/.env.local.example` missing (see the table above). | `git check-ignore -v` pointed at `frontend/.gitignore` line 34. | Commit "T-30: add the missing frontend/.env.local.example". |

Found but **not fixed** (none breaks the scenario; also listed in `docs/PLAN.md` open items):

- Whisper `small` hears "Bütçe" as "Büyükçe" in every run (model quality; T-26 measures it). Avoid that sentence in the demo.
- The summary label "Basic summary (no AI key)" also appears when a key exists but the call failed (run 4), which is misleading; the message has no field to tell the two cases apart.
- Home page copy mentions only Turkish and English.
- On a 1280 px screen the recap card wraps "1m 01s" onto two lines (390 px is fine). Cosmetic. No longer reproduces after the T-21 redesign: rechecked on 2026-12-15 at 1280 px with a 61-second meeting, "1m 01s" stays on one line.

## Not tested, and why

| Item | Why |
| --- | --- |
| Gemini summary with a real key | No Gemini key exists on this machine. Only the failure and no-key fallbacks were tested. |
| ElevenLabs read-aloud with real audio | No ElevenLabs key. Only the `mock` backend and the message flow were tested; nobody listened to a spoken translation. |
| A real microphone, Chrome's real permission prompt, real room noise, headphones and echo | The microphone was replaced as described above. |
| Safari itself, Firefox | WebKit (Playwright build) stood in for Safari; Firefox was not run. |
| Several physical devices (T-33) | One laptop only in this run. Tested afterwards in T-33 (Windows laptop + iPhone through Cloudflare quick tunnels, mock models): joining and subtitles in both directions work. See `docs/MULTI-DEVICE.md`. |
| The demo laptop of the team (Windows, i7, 16 GB per `docs/MVP-CHECK.md`) | This run was on a Mac. Timings there will be slower; T-22 measured 4.3 s median on that laptop. |

## Automated checks (step 6)

Run from the fresh clone with `backend/.env` present (the state a teammate has), logs in the output folder of this task.

| Command | Result |
| --- | --- |
| `cd backend && python -m pytest -q` | 164 passed, 3 skipped (the slow real-model tests) |
| `cd backend && ruff check .` | All checks passed |
| `cd frontend && npm run lint` | no output, exit 0 |
| `cd frontend && npm test` | 13 files, 57 tests passed |
| `cd frontend && npm run build` | build succeeded |

Screenshots (desktop 1280 px and 390 px, meeting screen and end-of-meeting screen, for each run and participant) and the raw results JSON are kept outside git, next to the harness; the repo keeps no images.
