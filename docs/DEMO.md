# Demo day (T-31)

Everything for the live demo in one file: a timed 3-minute script, the slide outline, the rehearsal log, the morning checklist and what to do when something breaks. Blanks (`____`) are for the team to fill in during rehearsal.

Setup this script assumes (as in `docs/DESIGN.md` section 2 and `docs/FINAL-CHECK.md`): one laptop, backend with real models (`MOCK_MODELS=0`, `WHISPER_MODEL=small`), frontend started by `scripts/demo.sh` (see "Demo day start"), two browser windows side by side on the projector (left: a normal Chrome window, right: a private window or a second browser), headphones on. Button labels are those of the redesigned room screen and of the ready screen (the step between the join form and the room) (PR #26, `task/T-21-redesign`); if that PR is not merged on demo day, the labels are the same, only the look differs.

## Demo day start (one command)

From the repo root on `main` (clean `git status`; the script refuses otherwise):

```bash
scripts/demo.sh
```

It starts the backend (real models, restarts itself if it crashes), builds and runs the frontend in production, a small proxy and one Cloudflare quick tunnel. Wait for the banner (the models warm up first, up to a few minutes; the script waits until the backend answers). It prints one public address that serves the pages and the backend together, so nothing needs a rebuild when the address changes, and an audience QR code:

- Speakers join at `<public address>/`; the stage is `<public address>/room/canli-demo/stage` (open the stage **from the public address**, its QR code uses the address the page was opened from); the audience opens `<public address>/listen/canli-demo`.
- Ctrl+C stops everything the script started. It never kills other programs: if port 3000, 3010 or 8000 is busy it stops with a message. Ports can be changed with `PROXY_PORT`, `NEXT_PORT`, `BACKEND_PORT`; `MOCK_MODELS=1 scripts/demo.sh` runs with fake models for a dry run; `--skip-build` reuses the last build.
- Do not use `npm run dev` on the day: it crashed once with a Turbopack panic. The script uses the production build.

Fallback plan, in this order:

1. **The tunnel does not come up.** Quick tunnels are best effort (on 2026-12-18 one registered but its address never resolved, even through 1.1.1.1). The script tries a second time with `--protocol http2`; if the address still does not answer it says so and keeps running in local mode.
2. **Local / hotspot mode.** Run `scripts/demo.sh --local` (or just keep the local mode the script fell back to). Put the laptop and the phones on the same Wi-Fi or on a phone hotspot. The script prints `http://<laptop IP>:3000/listen/canli-demo` and a QR code for it. Listening needs no microphone, so plain HTTP works on the phones; the speakers use the laptop itself (`http://localhost:3000/`), where the microphone is allowed.
3. **Everything fails.** Play the recorded `canli-demo` room (the recording under "Backup recordings" above).

If the backend crashes during the demo, the script restarts it within 2 seconds; speaker screens show "Reconnecting..." and rejoin by themselves with the same name and language, and the stage and audience phones do the same. Rooms live in memory, so a restart empties them: speakers rejoin, past captions are gone.

## Saved demo room (no team needed)

The room `canli-demo` replays a saved meeting (Mark in English, Serenay in Turkish, Lena in German; the price stays at 19 euros; two action items) while anyone is in it. Use it as a safe fallback when the live models or the network misbehave: open the home page, click "Watch a live demo", tick read-aloud. Listeners whose language is the speaker's hear the original speech, everyone else hears the dubbing. Nothing is computed during replay. Details: `backend/app/demo/replay.py`, rebuild with `backend/scripts/build_demo_recording.py`.

Cameras (T-49 to T-51): the camera needs `https` or `localhost`. On the demo laptop everything is `localhost`, so it works as is. A phone cannot use `http://192.168.x.x` for its camera: it needs the https tunnel of `docs/MULTI-DEVICE.md`. Speakers on the same Wi-Fi connect directly (STUN only); a speaker on mobile data or a hotel network with client isolation needs TURN (`docs/MULTI-DEVICE.md`, "Camera video across networks (TURN)") or a phone hotspot for every device. With `?camdebug=1` on a page, `window.__cameraDebug()` in the console prints the state of every connection.

## Roles

| Role | What they do | Person |
| --- | --- | --- |
| Narrator | Talks to the audience between the lines, keeps the time | ____ (open item "Who presents" in `docs/PLAN.md`) |
| Speaker TR | Speaks the Turkish lines, display name `Serenay` | ____ |
| Speaker EN | Speaks the English lines, display name `Doruk` | ____ |
| Laptop driver | Clicks the buttons, turns the right window's microphone on and off, watches the backend terminal | ____ (open item "who runs the demo laptop") |
| Camera on (beat 0:49) | Each speaker turns their own camera on (**V**). The driver watches the stage page on the projector: a face above the captions, switching to the speaker | the two speakers, the driver |

Both speakers use the laptop's microphone (or one shared USB headset microphone), so they stand on either side of the laptop and lean in for their line. The microphone is hands-free: one tap on **Microphone** (or the Space bar) opens it, and each sentence is sent by itself after a short pause. Both windows hear the same laptop microphone, so only the window of whoever speaks has its microphone on: the driver taps it on before the line and off after it.

## Demo script

Total: 3:00 (the camera beat of 15 s was added in T-51; the narration of the other beats was cut by 15 s, the translation lines were not). Timestamps: opening 0:00, join 0:12, camera on 0:49, line 1 1:04, line 2 1:18, line 3 1:32, line 4 1:46, line 5 2:00, end meeting 2:18, transcript and close 2:41. Room name: the next unused `demo-N` (write it here on the day: `demo-____`). A room whose meeting ended takes no new joins, and rooms live only in the backend's memory, so after a backend restart every name is free again but none of the old rooms exists.

Every sentence below was recognised word for word by Whisper `small` in all four runs of `docs/FINAL-CHECK.md`, and the expected subtitle is the translation seen in run 1 there. Small wording differences in the translation are normal. Do not say "Bütçe konusunda herkesin fikrini almak istiyorum": Whisper hears "Büyükçe" every time (`docs/PLAN.md` open items).

The models must already be warm (morning checklist item "warm-up"). The first utterance after a backend start takes 7 to 14 s instead of about 1.5 s.

### 0:00-0:12 Opening (Narrator)

"Six people, two languages, one meeting. Today each of us reads the meeting in our own language. Watch the two windows: left is Serenay in Turkish, right is Doruk in English."

What to click:
- Nothing yet. Both windows show the join screen ("Speak your language. Read theirs."), already open at `http://localhost:3000`.

### 0:12-0:49 Join and the ready screen (Laptop driver, Speaker TR)

Narrator: "Each person picks a room, a name and their language. No sign-up. Before anyone enters, the app checks the whole pipeline."

What to click:
- Right window first (so Serenay sees Doruk in "Already here"): Room `demo-N`, Name `Doruk`, Your language `English`. Tick **Read translations aloud**. Press **Join room**. On the ready screen allow the microphone in the browser prompt, then press **Skip test** (or **Join now**).
- Right window: press **Mute read-aloud** (speaker icon in the top bar) right away, so the sound only starts at 2:00. Make sure the microphone button reads "Tap to start listening" (off).
- Left window: Room `demo-N`, Name `Serenay`, Your language `Türkçe`. Leave "Read translations aloud" unticked. Press **Join room**. The ready screen opens, asks for the microphone (allow it) and lists "Doruk, reads English" under "Already here".
- Left window: Speaker TR says the sentence shown on the screen: "Merhaba, toplantıya hazırım." Three steps light up in order: **We hear you**, **We wrote it** (the Turkish words Whisper heard), **We translated it** (the English sentence). Narrator: "That is the whole product in five seconds, before we have joined."
- Left window: press **Join now**.
- Check both top bars show "Connected" and both names in the participant list. The test sentence is not in the room: the transcript starts empty.

### 0:49-1:04 Camera on (Both speakers, Laptop driver, Narrator)

Narrator: "Cameras are optional. Turn them on and the big screen shows the face of whoever is speaking, above the captions."

What to click:
- Both windows: press **V** (or the camera button in the dock, "Turn camera on"). Each room shows two tiles, yours mirrored. The first press may show the browser's camera prompt: it was already allowed the day before (morning checklist), so just wait 2 seconds.
- Projector (stage page `/room/demo-N/stage`, third screen or a tab shown on the projector): a speaker's face appears above the captions as soon as video arrives, and it switches to whoever speaks next.
- If a tile says "Connecting" for more than 5 seconds or the camera is blocked: do not wait. Follow "total camera failure live" in the table at the end and go on with the next line.

### 1:04-1:18 Line 1, Turkish (Speaker TR)

| Says (Turkish) | Left window (Serenay's own line) | Right window (Doruk reads) |
| --- | --- | --- |
| "Günaydın, toplantıyı başlatalım." | Günaydın, toplantıyı başlatalım. | Serenay: Good morning, let's get this meeting started. |

Narrator, while the line appears: "Whisper turns Serenay's speech into text, NLLB translates it, and Doruk reads it in English, about a second and a half later."

What to click:
- Left window: tap **Microphone** (the status reads "Listening"). Wait a moment until the level bar is alive.
- Speaker TR speaks one sentence, then pauses. The sentence is cut and sent by itself after about 0.8 s of silence ("Listening. Sending", then the line appears).
- Left window: tap **Microphone** again to turn it off, so it does not hear the English speaker next.

### 1:18-1:32 Line 2, English (Speaker EN)

| Says (English) | Right window (Doruk's own line) | Left window (Serenay reads) |
| --- | --- | --- |
| "Sure, I can take the first topic." | Sure, I can take the first topic. | Doruk: Tabii ki, ilk konuyu ben alabilirim. |

What to click:
- Right window: tap **Microphone** (or press the Space bar with the page focused), Speaker EN speaks one sentence and pauses, then tap **Microphone** again to turn it off.

### 1:32-1:46 Line 3, Turkish (Speaker TR)

| Says (Turkish) | Right window (Doruk reads) |
| --- | --- |
| "Bu hafta raporu bitirmemiz gerekiyor." | Serenay: We need to finish the report this week. |

What to click:
- Left window: tap **Microphone**, speak, pause, tap **Microphone** again.

### 1:46-2:00 Line 4, English (Speaker EN)

| Says (English) | Left window (Serenay reads) |
| --- | --- |
| "I will send the slides after the meeting." | Doruk: Toplantıdan sonra slaytları göndereceğim. |

Narrator: "Both directions work, and the same code path takes a third language: German is enabled as well."

What to click:
- Right window: tap **Microphone**, speak, pause, tap **Microphone** again.

### 2:00-2:18 Line 5, Turkish, read aloud (Speaker TR)

| Says (Turkish) | Right window (Doruk reads and hears) |
| --- | --- |
| "Bir sonraki toplantıyı cuma günü yapalım." | Serenay: Let's have the next meeting on Friday. (spoken by the ElevenLabs voice) |

Narrator: "Doruk can also listen instead of reading. One fixed voice, no voice cloning."

What to click:
- Right window: press **Unmute read-aloud** (the speaker icon).
- Left window: tap **Microphone**, speak, pause, tap **Microphone** again. Wait for the voice in the headphones or speakers.
- Skip this step if read-aloud is not set up (no ElevenLabs key or no internet): say Line 5 like Lines 1 to 4 and move on. Real ElevenLabs audio is not tested yet (`docs/FINAL-CHECK.md`, "Not tested"), so try it in rehearsal first.

### 2:18-2:41 End meeting and recap (Laptop driver)

Narrator: "When the meeting ends, everyone gets a summary and action items in their own language."

What to click:
- Either window: press **End meeting**, then press it again: the second press reads **Tap again to end for everyone**.
- Both windows switch to "Meeting ended" with the summary, the action items, the meeting numbers and "Who spoke".
- Expected without a Gemini key: the label "Basic summary (no AI key)" and action items picked from the lines, for Doruk for example "We need to finish the report this week." and "I will send the slides after the meeting.". With a working Gemini key the summary is written by Gemini and the label is gone.

### 2:41-3:00 Transcript and close (Narrator)

"Each person downloads the transcript in their language. Thank you; the numbers behind this are on the next slide."

What to click:
- Right window: press **Download transcript**. Open the downloaded `transcript-demo-N-en.txt` from the browser's download bubble and show the timestamped lines for two seconds.
- Switch to the slides (evaluation slide).

## Slide outline

Eight slides, little text, the live demo in the middle. Presenter per slide is open until the team decides the open item "Who presents" in `docs/PLAN.md`.

| # | Slide | Content | Source | Presenter |
| --- | --- | --- | --- | --- |
| 1 | Problem | People in one meeting who do not share a language. One sentence, one photo or sketch of a mixed meeting. Course: SENG 481, Team 25, topic P01. | `docs/DESIGN.md` sections 1 and 2 | ____ |
| 2 | What we built | A browser meeting room: a ready screen that checks the microphone, transcription and translation before you join, a hands-free microphone, everyone reads live subtitles in their own language, summary and transcript at the end. One screenshot of the room screen. | `README.md` "Demo in five lines" | ____ |
| 3 | Architecture | The diagram of `docs/DESIGN.md` section 4 (browser with MediaRecorder and WebSocket; FastAPI with RoomManager, process_utterance, Whisper, NLLB, summary, optional ElevenLabs). Render the Mermaid block (GitHub shows it as a picture) and take a screenshot. One line: "one backend process, one WebSocket per participant, no database". | `docs/DESIGN.md` section 4 | ____ |
| 4 | Models | Speech to text: faster-whisper `small`, CPU, int8. Translation: NLLB-200 distilled 600M (Turkish, English, German, one code path). Summary: Gemini free tier, extractive fallback without a key. Read-aloud: ElevenLabs, one pre-made voice. Why each (one line each, from the "Approaches considered" table). | `docs/DESIGN.md` sections 10 and 13, `docs/TECH-NOTES.md` | ____ |
| 5 | Live demo | Title only. Switch to the browser windows and run the Demo script above. | this file | Narrator + speakers |
| 6 | Evaluation | The slide text of `docs/EVALUATION.md` section "Slide" (PR #22, not on main yet). BLEU is final (T-27): tr->en 46.22, en->tr 32.0 on 30 sentences. WER per Whisper size and language: ____ (**waits for T-26**: human recordings). Latency p50 / p90 per model: ____ (**waits for T-28**: rerun with the human clips on the demo laptop). The draft report contains numbers from synthetic text-to-speech clips: do not put them on this slide as if they were final. | `docs/EVALUATION.md`, `backend/eval/results/*.csv` | ____ |
| 7 | Limitations and next steps | Limits: the microphone cuts sentences after a pause, it is not streaming recognition; one laptop on `localhost` (other devices need a tunnel, `docs/MULTI-DEVICE.md`); rooms only in memory; Whisper still mishears some Turkish words; small test sets (20 clips, 30 sentences); real Gemini and ElevenLabs paths not tested end to end yet. Next: streaming recognition, a larger human-voice test set, a GPU or a hosted deployment over HTTPS. | `docs/DESIGN.md` section 3, `docs/FINAL-CHECK.md` | ____ |
| 8 | Team and roles | Six names and what each built, read from the progress table in `docs/PLAN.md` (owner per task) on the day: backend core and integration, translation evaluation, error handling, visual polish and third language, text-to-speech, several devices. | `docs/PLAN.md` progress table, `README.md` "Team" | ____ |

## Rehearsal

Two full run-throughs with a timer, the second one exactly as on demo day (same laptop, projector or external screen if available, same people in the same places). Use a new room name for each run and write it down.

| Run | Date | Room | Laptop | Planned | Real duration | What went wrong | Fixed by |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | ____ | `demo-____` | ____ | 3:00 | ____ | ____ | ____ |
| 2 | ____ | `demo-____` | ____ | 3:00 | ____ | ____ | ____ |

Speaker positions: laptop in the middle, Speaker TR on the left (left window), Speaker EN on the right (right window), the driver in front of the keyboard, the narrator facing the audience on the side of the screen. Each speaker leans towards the microphone for their line and steps back after it. Headphones on the driver (read-aloud) so the sound does not reach the microphone.

Timing notes from the rehearsals: per line ____ s on average, slowest line ____ s, End meeting to summary ____ s.

### Automated rehearsal, T-55 (2026-12-18, agent, no humans)

Run by an AI agent on one MacBook Pro (Apple M4 Pro, macOS 27.2.1), `scripts/demo.sh --local` from a fresh worktree of `origin/main` (commit `f69d115`), **real models** (`MOCK_MODELS=0`, `WHISPER_MODEL=small`, real keys from `backend/.env`), custom ports 3045/3046/8045, driven by headless Chrome 159 over the DevTools protocol with Chrome's fake camera. The speaker's "microphone" was a synthesized Turkish sentence ("Günaydın, toplantıyı başlatalım.", macOS `say`) injected as the microphone stream (Chrome's fake-audio-file flag gave no usable speech). Whole driven run: about 85 s (a shortened flow, not the 3:00 script). Raw screenshots: `docs/screenshots/T-55/`. A silent recording of this run (1920x1080 H.264, 83 s, 3.5 MB, beat labels burned in) is embedded in the hidden last slide, "Backup demo", of `docs/presentation/SENG481-Meeting-Translate.pptx`; the PDF copy does not contain it. This run predates later changes on `main` (speech recognition #83, live voice between participants #82, demo room audio #78, text chat #101, lobby preview #95) and was not repeated on the current `main`.

| Beat | What ran | Result |
| --- | --- | --- |
| Home, "Watch a live demo" | opened the recorded room `canli-demo` and watched 12 s | PASS: 6 people, replayed captions, `02-recorded-room.jpg` |
| Stage page, `canli-demo`, 1920x1080 | `/room/canli-demo/stage` with the QR card | PASS: `03-stage-recorded.jpg` |
| Join live room `demo-t55r7` (Serenay, TR) and a second tab (Doruk, EN) | join form, ready screen, "Skip test", room | PASS, about 7 s from "Join room" click to the room |
| Camera on | press **V** | PASS: fake camera tile, `06-room-camera.jpg`; stage showed Serenay's face above the captions in the video |
| Spoken line, real Whisper + NLLB | the Turkish sentence | PASS: the caption "Günaydın, toplantıyı başlatalım." and the translation "Good morning, let's start the meeting." appeared 4.0 s after the microphone was opened (polled every 0.5 s); Doruk's tab and the stage showed both, `08-stage-live.jpg` |
| End meeting | red button, **End for everyone** | PASS: recap with summary, 1 action item, numbers; under 1 s after the click (polled every 0.3 s); `09-recap.jpg` |

Glitches seen:

1. Reusing a room name after its meeting ended gives "This meeting has ended. Use a new room name for a new meeting." (designed behaviour, listed in "If something fails"): use a fresh `demo-N` for every run. Cost this run two failed attempts.
2. The first two driven attempts produced no caption at all because Chrome's fake audio file flag delivered no speech; test-harness issue, not an app bug.
3. The stage page of a live room keeps showing "Nobody has joined from a phone" (no phone joined in this run); the stage did not switch to a recap when the meeting ended (only the room tabs did). Not verified whether that is intended.
4. The log above names one injected sentence, but the recap in `09-recap.jpg` counts 3 utterances and 9 words in 13 s, and `08-stage-live.jpg` shows an earlier Serenay entry fading above the current caption. The cause was not investigated.

NOT TESTED (needs people or devices): a real projector, real phones (iPhone Safari, Android Chrome) through the QR, reactions from phones on the stage, the assistant question, two laptops, venue Wi-Fi, the Cloudflare tunnel, ElevenLabs read-aloud audio, live human presenters and real voices, the full 3:00 script with all five lines in both directions, the failure drill, the second rehearsal, per-beat stopwatch timings by a human, camera checks on real devices (`docs/CAMERA-CHECK.md` M-1, M-6, M-9 to M-15).

Camera rehearsal log (T-51; the rehearsals need the real team on real devices, nothing here was filled in by an agent):

| Run | Date | Room | Who ran it | Real duration (limit 3:10) | What went wrong |
| --- | --- | --- | --- | --- | --- |
| 1 | ____ | `demo-____` | ____ | ____ | ____ |
| 2 | ____ | `demo-____` | ____ | ____ | ____ |

Failure drill "camera dies live" (do it once, with a stopwatch): date ____, time from the first sign of trouble to the next script line ____ s, who did it ____.

### Backup recordings

Two recordings, both kept **outside git** (no video goes into the repo):

1. **Offline UI recording (exists).** A 67-second screen recording of the demo-mode room (`/room/demo?demo=1`, scripted fake meeting, no backend and no models): join screen filled in, captions arriving, a microphone tap, End meeting twice, the recap with summary, action items and Download transcript. It shows the screens only, not a real translation. MP4 (H.264, 1280x760, about 1 MB) plus a 34-second GIF of the same run. Copy both onto the USB stick: path on the stick `____`. A third, short recording (to make) shows the stage switching between two speakers.
2. **Real run recording (still to make; it must now include the camera beat).** One good rehearsal run with real models, with the camera beat, recorded with the system screen recorder (Windows: Win+Alt+R in Xbox Game Bar; macOS: Cmd+Shift+5). This is the one to play if the live demo fails. Until it exists, the silent automated T-55 recording (fake camera, synthesized voice) in the hidden last slide of the PowerPoint deck is the stand-in. Path on the laptop `____`, copy on the USB stick `____`.

## Morning checklist

Checklist dry run done the day before on: ____ (date), by ____.

- [ ] Laptop charged to 100 %, power adapter and HDMI or USB-C display adapter in the bag.
- [ ] `git pull` on `main` done the day before, not on the morning; `cd backend && python -m pytest -q` green.
- [ ] `backend/.env` has `MOCK_MODELS=0`, `WHISPER_MODEL=small`, `SUPPORTED_LANGUAGES=tr,en,de`, and the keys if used: `GEMINI_API_KEY`, `TTS_BACKEND=elevenlabs` with `ELEVENLABS_API_KEY`.
- [ ] Models already in the cache (one real run done the day before); no download on the presentation Wi-Fi. At least 10 GB free disk.
- [ ] Backend started at least 10 minutes early: `uvicorn app.main:app --port 8000`, terminal kept visible to the driver.
- [ ] Warm-up: two windows join room `warmup`, one Turkish and one English utterance (two people in the room, so the translator loads too). Both subtitles appear in about 2 s. Leave the room without pressing End meeting.
- [ ] Frontend running: `cd frontend && npm run dev`, `http://localhost:3000` opens in both windows on the join screen.
- [ ] Microphone permission granted for `localhost:3000` in both windows: open the join screen, press **Join room** and allow the microphone on the ready screen (it asks there, not in the room). Leave the ready screen with **Skip test**; the browser remembers the answer.
- [ ] Ready screen rehearsed once with each speaker: all three steps light (We hear you, We wrote it, We translated it). If step 2 stays on "Writing it down" for 10 s, the models were cold: that is the warm-up.
- [ ] Headphones plugged in, system volume about 60 %, the right microphone picked in the system settings.
- [ ] Wi-Fi checked; phone hotspot ready as a backup (Gemini summary and read-aloud need internet, the rest works offline).
- [ ] Notifications, chat apps and automatic updates off; other heavy programs closed (they slow the models down).
- [ ] Camera permission granted for the demo origin on each laptop (one full run with cameras the day before; the browser remembers the answer).
- [ ] Camera lights tested on each laptop; no other app holds a camera (Zoom, Teams, FaceTime, Photo Booth closed).
- [ ] Stage page open on the projector (`http://localhost:3000/room/demo-____/stage`) with a speaker's video visible during the warm-up; looked at once at the projector's resolution (the box, the captions and the QR card do not overlap).
- [ ] `MAX_CAMERAS` not lowered in `backend/.env` (default 4).
- [ ] TURN variables either filled and verified with the Trickle ICE page (`docs/MULTI-DEVICE.md`) or deliberately empty (all speakers on one Wi-Fi or one hotspot).
- [ ] Slides open on the right slide, presenter view tested on the projector.
- [ ] Backup recordings on the laptop and on the USB stick, opened once in the video player.
- [ ] Next unused room name written in the Demo script (`demo-____`).

## If something fails

| What happens | What you see | What to do |
| --- | --- | --- |
| Gemini fails or no key | Summary label "Basic summary (no AI key)" | Nothing: the extractive summary is the designed fallback. Say "without a network the summary is extractive". |
| ElevenLabs fails or quota ends | Toast "Read aloud unavailable", no sound | Press **Mute read-aloud** and keep going with subtitles; skip the read-aloud sentence in the narration. |
| Microphone blocked | Ready screen: "Microphone blocked" with a **Try again** button; in the room: "Microphone blocked. Allow it in the browser address bar and tap the microphone again." under the microphone button | Click the lock or microphone icon in the address bar, set Microphone to Allow, press **Try again** (reload the page if it still fails); or let the speaker use the other window. Joining without a microphone always works. |
| Ready screen: "We cannot reach the server." or step 2 or 3 stays red | A red line under the step | The backend is not running on port 8000 or the models failed: check the backend terminal, press **Try again**, or press **Skip test** and join. |
| Models too slow (more than 5 s per line) | Subtitles arrive late | Between runs: set `WHISPER_MODEL=base` in `backend/.env`, restart the backend, warm up again. Live: keep talking, the line arrives. |
| First line takes 10 s or more | Nothing for a long time after the first press | The warm-up was skipped. Wait; the next lines are fast. |
| Network down | No Gemini summary, no read-aloud | Everything else runs offline on `localhost`: carry on, the summary falls back to extractive. |
| A wrong word in a subtitle | For example "Büyükçe" instead of "Bütçe" | Say "Whisper is not perfect on Turkish, this is in our evaluation" and go on. Do not repeat the line more than once. |
| "Didn't catch that, try again." | Short message above the microphone button | The sentence was too short or too quiet: speak closer to the microphone and say a full sentence. |
| The wrong window's subtitles fill with nonsense | Both windows show lines the speaker did not say | Both microphones were on at once. Tap **Microphone** off in the window that is not speaking. |
| Join refused: "This meeting has ended. Use a new room name for a new meeting." | Message under the Room field | Use the next `demo-N` in both windows. |
| "Connection lost. Press Reconnect to join the room again." | Bar above the microphone button, top bar says "Offline" | Check the backend terminal. If it still runs, press **Reconnect**. If it crashed, start it again; rooms are gone, so join a new room name. |
| Microphone button says "Waiting for the connection" | Grey dashed button | The backend is not running or not on port 8000: start it, reload the page. |
| Camera blocked | Tile says "Camera blocked"; the button is muted | Click the lock icon in the address bar, set Camera to Allow, press **Try again**. If it does not work in 10 seconds, leave the camera off: the room works without it. |
| No camera found | Note "No camera" | Leave it off. The avatar tile shows initials; translation is unaffected. |
| Camera in use | Note "Camera busy" | Close the other app that uses the camera (Zoom, FaceTime), press **Try again**, or leave it off. |
| Tiles stuck on "Connecting" | Grey tiles with a spinner for more than 5 s | Press **Reconnect** on the tile once. If it stays, turn the cameras off (**V**); on different networks this means TURN is missing. |
| Video from one person only | One tile live, the other "Video unavailable" | Press **Reconnect** on that tile; otherwise carry on with one camera. |
| Stage shows no video | Projector page has captions but no face | Check that a speaker's tile is live in the room window; reload the stage page once (it rejoins by itself). If still empty, go on: the captions are the demo. |
| Camera limit note | "The room already has 4 cameras on" | Someone turns theirs off. Does not affect speaking or captions. |
| Laptop fan loud or translation slower | Fan noise, subtitles arrive later than about 2 s | Turn the cameras off (**V**): the demo does not need them. |
| **Total camera failure live** | Anything above that does not clear within 10 s | The presenter (or the driver) presses **V** (or the camera button) in every window to turn every camera off, says "the translation does not need cameras" and carries on with the script from the next line. No reload, no new room. |
| Total failure (laptop, backend or browser) | Nothing works within 30 s | Narrator: "Here is the same run recorded yesterday." Play the real run recording (or, if that does not exist, the offline UI recording), then show the evaluation slide. |
