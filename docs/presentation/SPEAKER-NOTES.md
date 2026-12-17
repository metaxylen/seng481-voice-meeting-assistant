# Speaker notes

Generated from `index.html` by `export-notes.mjs`; edit the notes in `index.html`, not here.

## 1. Cover

Open with the promise, not the title. Say it in one breath: "Everyone in a meeting speaks their own language and reads the subtitles in theirs." Then name the topic: SENG 481, team 25, topic P01, a voice translation assistant that is a meeting assistant. Do not read the six names; the team slide at the end covers them. Next: one concrete example of the problem.

## 2. Problem

Problem: people in the same room, or on a Zoom or Discord call, who do not share a language (DESIGN.md section 2). Walk the example left to right: Serenay says a Turkish sentence, Doruk reads it in English. This exact pair comes from the evaluation clips (clip tr0), so it is real output, not a mock-up. Point out that the app does not carry voice between people; it is the translation screen next to the call. Click once per element: bubble, arrow, bubble, then the last sentence.

## 3. What we built

This is the room screen. Left, the captions: the newest line is large, with the speaker's name and the language direction (TR to EN); under it the original text in the speaker's language. Right, who is in the room and the highlights that the app picks out by simple word rules: decisions, actions, questions. The four points: hands-free microphone (one tap, no holding), three languages (Turkish and English required, German as the bonus), live highlights, and the end-of-meeting recap. GAP for the team: this screenshot was taken on 2026-12-15, before the last UI polish (PR #47); the cropped image hides the old "Hold to talk" label, but retake room-desktop.png from the final UI and the slide updates by itself.

## 4. One sentence

Follow one sentence from left to right. The browser records one sentence and sends it over the WebSocket; the server transcribes it with Whisper, translates it with NLLB once per target language (not once per viewer), and sends the subtitle to everyone. The numbers are medians from docs/EVALUATION.md, section "Latency after the speed-up": speech to text 502 ms, translation 223 ms, median of the totals 740 ms (medians do not add up exactly, which is why the bar is labelled as server time and 740 is the median of the totals). One backend process, one WebSocket per participant, no queue, no database (DESIGN.md section 4). Be honest about the scope: this is the server only, on a Mac; the demo laptop is a different machine (see the speed slide).

## 5. Models

Four models, one line on why each. Whisper small: good Turkish at an acceptable speed on a CPU (the evaluation compares base and small). NLLB-200 distilled 600M: one open model for every direction between tr, en and de, converted once to CTranslate2 int8 so it is fast on a CPU. Gemini free tier writes the summary; if there is no key, or the call fails, an extractive fallback writes it and the recap labels it "Basic summary (no AI key)". ElevenLabs is the optional read-aloud. Say plainly that the last two chips are amber for a reason: no team machine had a valid Gemini or ElevenLabs key during testing (docs/submission-checklist.md items 4 and 5). Do not promise the real audio or the real summary in the demo unless a key was tested before the day.

## 6. Live demo

Switch to the browser. Follow the timed script in docs/DEMO.md (3:00): join and ready screen, five lines (Turkish, English, Turkish, English, one read aloud), End meeting, recap, transcript. Keep the sentence "Bütçe" out of the demo: Whisper small hears it as "Büyükçe" in every run. Use a new room name each time (a finished room refuses new joins). If something breaks, play the backup recording and say what you are watching (docs/DEMO.md "If something fails"). GAPS to close before the day: who presents and who drives the laptop (blank in DEMO.md), two timed rehearsals (the rehearsal table is empty), and the real-model backup recording, which is still to be made. The screenshots on this slide are from 2026-12-15 and the phone image shows the pre-polish layout; retake them from the final UI.

## 7. Accuracy

Word error rate per Whisper size and language, from backend/eval/results/wer.csv: base 23.3% (Turkish) and 10.5% (English); small 15.6% and 11.4%. So small is clearly better for Turkish, about the same for English. BLEU from bleu.csv: Turkish to English 46.22, English to Turkish 32.0 on 30 sentence pairs, measured on clean text, so it scores the translator alone. Say it before anyone asks: the WER clips are synthetic (macOS text-to-speech: one Turkish voice, four English voices), 10 per language, so recognition is better than it would be with a real voice in a noisy room. The course asks for human recordings from at least 4 teammates; until they exist this slide must say "synthetic". When the human clips are recorded, run python -m eval.run_wer --models base small and replace the four WER values in deck.js (DATA.wer); the bars and the chip text follow.

## 8. Speed

The live demo only works if it is fast and predictable. Before the speed-up work the same sentences took a median of 2061 ms with a spread from 1430 to 5008 ms; the spread is what a live demo feels. After it (translation on CTranslate2 int8 with 4 threads, Whisper greedy decoding, models warmed up at start) every clip took 654 to 842 ms, maximum 868 ms. The bars are the per-clip medians from the table in docs/EVALUATION.md: rose is before, amber is after. The third number, 1449 ms, is the p50 of the earlier 60-utterance run with Whisper small against the 3000 ms target in DESIGN.md section 9. Be straight about the limit: these are server-side numbers on an M4 Pro, synthetic clips, no browser or network; the team's Windows demo laptop measured a 4.3 s median in the earlier laptop check, before the speed-up, and was not re-measured. Rerun python -m eval.run_latency on that laptop if there is time and replace the numbers in deck.js (DATA.latency).

## 9. It holds up

Three proofs. One: 309 backend tests (5 slow real-model tests are skipped by default) and 242 frontend tests, re-run on 2026-12-17, plus lint and CI that also checks commit messages. Two: docs/FINAL-CHECK.md, four scenario runs, each with 15 utterances (6 Turkish, 6 English, 3 German) through real browsers: no timeouts, no error messages, summary visible on all three screens, transcript downloads in all three languages; Whisper wrote exactly what was said in 14 of 15 sentences each time; the one miss is always "Bütçe". Three: the audience test, 80 viewer WebSockets plus two speakers: nothing missed, doubled or in the wrong language, and every viewer has the caption within 5.2 ms of the first with mock models (1.5 ms with real models). The limit: all clients ran on the same laptop, so the phones' network time is not in the number. Still untested: a real microphone with the Chrome permission prompt, and real phones in numbers.

## 10. Limits and next

Say the limits before the audience finds them; it reads as confidence. From docs/DEMO.md slide 7 and docs/submission-checklist.md: the microphone cuts a sentence after a pause, so subtitles appear per sentence and not word by word; Whisper small mishears "Bütçe"; the test sets are small and synthetic; rooms are in memory, one backend process, and other devices need a tunnel (docs/MULTI-DEVICE.md); the real Gemini and ElevenLabs paths were never run with a valid key. Next steps: streaming recognition, a human-voice test set, GPU or hosted. Do not add promises that are not in the repo.

## 11. Team

Roles are read straight from the progress table in docs/PLAN.md (owner per task): 33 tasks Alparslan, 4 Zerda, 3 Doruk, 2 Semiha, 1 Serenay, 1 Yiğit. If the team shared the work differently in practice, change the six lines here before presenting; do not present numbers the team will contradict. GAP: the "Presenter" column of the slide outline in docs/DEMO.md is still blank (open item "Who presents" in docs/PLAN.md). Decide, then write the names into these notes.

## 12. Thank you

Stop on this slide and take questions. Likely questions and honest answers: Why not stream? Sentences are cut at pauses; streaming recognition is the next step. How good is Turkish? 15.6% WER with small on synthetic clips, weaker than English, human recordings pending. Does it need internet? Whisper and NLLB run locally; only the optional Gemini summary and ElevenLabs voices call out. Is the transcript saved? It is kept in memory during the meeting and offered as a download at the end; there is no database.

