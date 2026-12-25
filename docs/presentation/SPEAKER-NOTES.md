# Speaker notes

Generated from `index.html` by `export-notes.mjs`; edit the notes in `index.html`, not here. The presenter lines are placeholders: the team decides who presents which slide and writes the names into the `PRESENTERS` list in `export-notes.mjs`, then reruns it.

## 1. Cover

**Presenter:** [PRESENTER NAME: to be filled in]

Open with the promise, not the title. Say it in one breath: "Everyone in a meeting speaks their own language and reads the subtitles in theirs." Then name the topic: SENG 481, team 25, topic P01, a voice translation assistant that is a meeting assistant. Do not read the six names; the team slide at the end covers them. Next: one concrete example of the problem.

## 2. Problem

**Presenter:** [PRESENTER NAME: to be filled in]

Problem: people in the same room, or on a Zoom or Discord call, who do not share a language (DESIGN.md section 2). Walk the example left to right: Serenay says a Turkish sentence, Doruk reads it in English. This exact pair comes from the evaluation clips (clip tr0), so it is real output, not a mock-up. Point out that the app does not carry voice between people; it is the translation screen next to the call. Click once per element: bubble, arrow, bubble, then the last sentence.

## 3. What we built

**Presenter:** [PRESENTER NAME: to be filled in]

This is the room screen. Below the tiles, the captions: the newest line is large, with the speaker's name and the language direction (TR to EN); under it the original text in the speaker's language. Above the caption, the people in the room with a ring around whoever is speaking; the highlights are picked out by simple word rules: decisions, actions, questions. The four points: hands-free microphone (one tap, no holding), three languages (Turkish and English required, German as the bonus), live highlights, and the end-of-meeting recap with analytics. Dubbing is optional: each speaker gets a different ElevenLabs voice for the listeners who ticked "Read translations aloud". The screenshot was retaken on 2026-12-18 from the current main: three browser windows with fake cameras (the green test pattern) plus three scripted speakers, mock models, so the sentences are scripted. The tag above the caption (Decision) is the live highlight. The next slide covers the camera tiles.

## 4. Live video

**Presenter:** [PRESENTER NAME: to be filled in]

Video was added in the last days (T-49 signalling and the WebRTC engine, T-50 the camera UI, T-51 stage video). Say the idea first: the subtitles already work, so people also see each other, like a normal call. Technically: every browser opens a direct WebRTC connection to every other browser (the diagram: four people, six links). The backend only passes the handshake messages, no video ever goes through it, so there is no media server to run. At most 4 cameras per room, captured at 720p; the ring around a tile follows who is speaking, and the stage screen shows the speaker. Be honest about the test: we tested with Chrome's fake cameras (the green test pattern in the screenshot) in several windows on one laptop and with the unit tests; we have not tried it across real networks, and the optional TURN relay for strict networks is not set up. The phone screenshot is the same room at 390 px. Presenter: see the placeholder at the top of this slide's notes.

## 5. AI assistant

**Presenter:** [PRESENTER NAME: to be filled in]

This is the feature that is not just translation. Next to the subtitles there is an AI assistant panel (T-41): a running summary, the decisions, the action items with an owner when someone is named, and a box "Ask the meeting" with one-tap presets. The answer comes back in the language of the person who asked, and the notes refresh at most every 30 seconds, because each refresh is one Gemini call. The screenshot is the real panel on a phone with a scripted Turkish meeting; the question is "What did we decide?". Be honest: the real Gemini path has not been run by the team with a valid key (the panel says "AI assistant needs a Gemini key" without one, and captions, translation and the recap keep working). Do not promise live AI answers in the demo unless a key was tested before the day.

## 6. One sentence

**Presenter:** [PRESENTER NAME: to be filled in]

Follow one sentence from left to right. The browser records one sentence and sends it over the WebSocket; the server transcribes it with Whisper, translates it with NLLB once per target language (not once per viewer), and sends the subtitle to everyone. The numbers are medians from docs/EVALUATION.md, section "Latency after the speed-up": speech to text 502 ms, translation 223 ms, median of the totals 740 ms (medians do not add up exactly, which is why the bar is labelled as server time and 740 is the median of the totals). One backend process, one WebSocket per participant, no queue, no database (DESIGN.md section 4). Be honest about the scope: this is the server only, on a Mac; the demo laptop is a different machine (see the speed slide).

## 7. Models

**Presenter:** [PRESENTER NAME: to be filled in]

Four models, one line on why each. Whisper small: good Turkish at an acceptable speed on a CPU (the evaluation compares base and small). NLLB-200 distilled 600M: one open model for every direction between tr, en and de, converted once to CTranslate2 int8 so it is fast on a CPU. Gemini free tier writes the summary; if there is no key, or the call fails, an extractive fallback writes it and the recap labels it "Basic summary (no AI key)". ElevenLabs is the optional dubbing: one distinct voice per speaker (T-45), model eleven_flash_v2_5, which covers Turkish, English and German. On 2026-12-18 the team ran it end to end with a real key: two speakers, two different voices, the caption arrived in about 0.75 s and the voice in about 1.3 s (team test, not in docs/EVALUATION.md, so say "about" and do not quote it as a benchmark). The Gemini chip is amber for a reason: no valid Gemini key was tested, only the no-key fallback and a failing key. Do not promise the real AI summary in the demo unless a key was tested before the day.

## 8. Live demo

**Presenter:** [PRESENTER NAME: to be filled in]

Switch to the browser. Follow the timed script in docs/DEMO.md (3:00): join and ready screen, five lines (Turkish, English, Turkish, English, one read aloud), End meeting, recap, transcript. Keep the sentence "Bütçe" out of the demo: Whisper small hears it as "Büyükçe" in every run. Use a new room name each time (a finished room refuses new joins). If something breaks, play the backup recording and say what you are watching (docs/DEMO.md "If something fails"). The three pictures were taken on 2026-12-18 from the current app with scripted participants and mock models: the projector page with the QR code and floating reactions, the audience page on a phone, and the recap with action items and the meeting numbers. Open items before the day: who presents and who drives the laptop, two timed rehearsals, and the real-model backup recording, which is still to be made.

## 9. Accuracy

**Presenter:** [PRESENTER NAME: to be filled in]

Word error rate per Whisper size and language, from backend/eval/results/wer.csv: base 23.3% (Turkish) and 10.5% (English); small 15.6% and 11.4%. So small is clearly better for Turkish, about the same for English. BLEU from bleu.csv: Turkish to English 46.22, English to Turkish 32.0 on 30 sentence pairs, measured on clean text, so it scores the translator alone. Say it before anyone asks: the WER clips are synthetic (macOS text-to-speech: one Turkish voice, four English voices), 10 per language, so recognition is better than it would be with a real voice in a noisy room. The course asks for human recordings from at least 4 teammates (T-26); until they exist this slide must say "synthetic". When the human clips are recorded, run python -m eval.run_wer --models base small and replace the four WER values in deck.js (DATA.wer); the bars and the chip text follow.

## 10. Speed

**Presenter:** [PRESENTER NAME: to be filled in]

The live demo only works if it is fast and predictable. Before the speed-up work the same sentences took a median of 2061 ms with a spread from 1430 to 5008 ms; the spread is what a live demo feels. After it (translation on CTranslate2 int8 with 4 threads, Whisper greedy decoding, models warmed up at start) every clip took 654 to 842 ms, maximum 868 ms. The bars are the per-clip medians from the table in docs/EVALUATION.md: rose is before, amber is after. The third number, 1449 ms, is the p50 of the earlier 60-utterance run with Whisper small against the 3000 ms target in DESIGN.md section 9. Be straight about the limit: these are server-side numbers on an M4 Pro, synthetic clips, no browser or network; the team's Windows demo laptop measured a 4.3 s median in T-22, before the speed-up, and was not re-measured. Rerun python -m eval.run_latency on that laptop if there is time and replace the numbers in deck.js (DATA.latency).

## 11. It holds up

**Presenter:** [PRESENTER NAME: to be filled in]

Three proofs. One: 473 backend tests (5 slow real-model tests are skipped by default) and 547 frontend tests, re-run on 2026-12-20 on this branch (the camera work added many), plus lint and CI that also checks commit messages. Two: docs/FINAL-CHECK.md, four scenario runs, each with 15 utterances (6 Turkish, 6 English, 3 German) through real browsers: no timeouts, no error messages, summary visible on all three screens, transcript downloads in all three languages; Whisper wrote exactly what was said in 14 of 15 sentences each time; the one miss is always "Bütçe". Three: the audience test, 80 viewer WebSockets plus two speakers: nothing missed, doubled or in the wrong language, and every viewer has the caption within 5 ms of the first with mock models (1.5 ms with real models). The limit: all clients ran on the same laptop, so the phones' network time is not in the number. Still untested: a real microphone with the Chrome permission prompt, and real phones in numbers.

## 12. Limits and next

**Presenter:** [PRESENTER NAME: to be filled in]

Say the limits before the audience finds them; it reads as confidence. From docs/DEMO.md slide 7 and docs/submission-checklist.md: the microphone cuts a sentence after a pause, so subtitles appear per sentence and not word by word; Whisper small mishears "Bütçe"; the test sets are small and synthetic; rooms are in memory, one backend process, and other devices need a tunnel (docs/MULTI-DEVICE.md); the real Gemini path was never run with a valid key (ElevenLabs dubbing was, on 2026-12-18); camera video was tested with fake cameras only and has no TURN relay for strict networks. Next steps: streaming recognition, a human-voice test set, GPU or hosted. Do not add promises that are not in the repo.

## 13. Team

**Presenter:** [PRESENTER NAME: to be filled in]

Roles are read straight from the progress table in docs/PLAN.md (owner per task): 34 tasks Alparslan, 4 Zerda, 4 Semiha, 3 Doruk, 3 Yiğit, 1 Serenay (including the open ones). If the team shared the work differently in practice, change the six lines here before presenting; do not present numbers the team will contradict. Open: the "Presenter" column of the slide outline in docs/DEMO.md is still blank (open item "Who presents" in docs/PLAN.md). Decide, then write the names into these notes.

## 14. Thank you

**Presenter:** [PRESENTER NAME: to be filled in]

Stop on this slide and take questions. Likely questions and honest answers: Why not stream? Sentences are cut at pauses; streaming recognition is the next step. How good is Turkish? 15.6% WER with small on synthetic clips, weaker than English, human recordings pending. Does it need internet? Whisper and NLLB run locally; only the optional Gemini summary and ElevenLabs voices call out. Is the transcript saved? It is kept in memory during the meeting and offered as a download at the end; there is no database.

