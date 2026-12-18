<div class="title-page">
<p class="course">SENG 481 Introduction to Generative AI</p>
<h1 class="doc-title">Voice Translation Meeting Assistant</h1>
<p class="subtitle">Live translated subtitles for multilingual meetings, built from open speech and translation models</p>
<p class="topic">Assigned topic: P01, Voice translation assistant, this will be a meeting assistant</p>
<p class="team-title">Team 25</p>
<ul class="team">
<li>Semiha Çıtırkı</li>
<li>Serenay Kumandaveren</li>
<li>Zerda Güngör</li>
<li>Alparslan Kılınç</li>
<li>Doruk Bayram Kılıç</li>
<li>Yiğit Burak Çetin</li>
</ul>
<p class="date">18 December 2026</p>
<p class="repo">Repository: github.com/metaxylen/seng481-voice-meeting-assistant</p>
</div>

<div class="pb"></div>

## Abstract

We built a browser meeting room in which every participant speaks their own language and reads live subtitles in theirs. Five languages are supported: Turkish, English, German, Spanish and French. A voice-activity detector in the browser cuts speech into sentences. The server transcribes each finished sentence with Gemini (`gemini-transcribe-1`) with Whisper (through faster-whisper) as the fallback, translates the text once per target language with Meta's NLLB-200 (distilled, 600M parameters, run through CTranslate2), and sends the result to every reader at the same moment. While a person is still speaking, a live partial caption shows what has been heard so far. Around this core the project adds a projector "stage" view, audience phones that join by QR code, live emoji reactions, auto-detected highlights, a live AI assistant, a recap with analytics, subtitle and transcript downloads, optional dubbing with ElevenLabs voices, peer-to-peer 720p camera video, live voice between participants, and a recorded five-language demo room that anyone can open with one click.

On an Apple M4 Pro laptop (CPU only) a spoken sentence of two to three seconds reaches the other participants in a median of 740 ms with the local models (with the optional Gemini translation, about 1.8 to 3.2 s were measured in single runs, for better wording). Whisper `small` reaches a word error rate (WER) of 15.6 % on Turkish and 11.4 % on English test clips; NLLB-600M reaches BLEU 46.2 (Turkish to English) and 32.0 (English to Turkish) on 30 sentences. These numbers come from small, partly synthetic test sets and we say so wherever they appear. The backend has 453 automated tests (5 more are skipped) and the frontend 521; a test with 80 simulated phones showed no missed or wrong-language captions. The AI coding agents we used are listed in the AI tools statement in section 10.

## 1. Problem and goals

People who do not share a language still have to sit in the same meeting. Human interpreters are expensive and slow to arrange, and generic translation apps work on one phone, one person at a time. The task assigned to our team was a voice translation assistant for meetings.

We turned the topic into five goals.

1. **Everyone reads in their own language.** A participant joins a room with a name and a language and sees every other speaker's sentences in that language, labelled with the speaker's name.
2. **Fast enough to follow.** The design target is at most about 3 seconds from the end of a sentence to the subtitle, on a laptop CPU, without a GPU and without paid APIs.
3. **Works in front of a class.** The same meeting can be shown on a projector, read on 80 audience phones, and survive a flaky network; a recorded demo room keeps the demo possible when the network or the models fail.
4. **Useful after the meeting.** The room offers a transcript (TXT, SRT, VTT), a summary with action items, and recap statistics.
5. **Measured honestly.** WER, BLEU and latency are measured with scripts that live in the repository, and their limits are written down.

Non-goals are decisions, not omissions: there is no voice cloning, no database, no accounts, and no cloud deployment. A room is joined by knowing its name. (An earlier version also left out live voice between people; it was added in the last days, see section 3.)

## 2. System architecture

The system is one FastAPI backend process and one Next.js frontend. Each participant keeps one WebSocket open to the backend. There is no queue and no database; rooms live in memory. Figure 1 shows the main data paths, including the optional Gemini and ElevenLabs services and the peer-to-peer media meshes.

![Figure 1: System architecture. Solid arrows are the caption path, dashed grey arrows are optional services, the blue dashed line is peer-to-peer camera video and live voice.](architecture.svg)

**Life of one sentence.** (1) The participant taps the microphone once. The browser asks for the microphone a single time and keeps the stream open. (2) A segmenter reads the signal level every 50 ms, learns the room noise in the first 300 ms, starts a sentence when the level rises above 2.5 times the noise and ends it after 800 ms of quiet (it was briefly 500 ms; the longer pause stops sentences with a natural pause from being cut in two, see section 5.1); clips shorter than 400 ms are dropped, and a short pre-roll keeps the first syllable. (3) While the person is still speaking, the browser also sends the audio so far about once a second as a `partial_audio` message, and the backend answers with a dim, italic partial caption in the speaker's own language (never translated or stored); the final clip is sent as one JSON `utterance` message with base64 audio and replaces the partial. (4) The backend checks limits, runs speech-to-text in a worker thread behind a semaphore, and sends the speaker a `transcript` message so they can see what the model heard. (5) For each distinct target language among the other readers it runs the translator once, however many people read that language. (6) It sends one `translation` message per reader, concurrently, with the timings of each stage, and stores the line in the transcript.

The full message protocol (join, utterance, translation, summary, reaction, camera and signaling messages, error codes) is specified in `docs/DESIGN.md` section 6 and is covered by protocol tests on both sides.

## 3. Components

**One-command demo start and one-click join.** `scripts/demo.sh` starts the backend, the production frontend, a same-origin proxy and a public Cloudflare tunnel with one command, prints the room links and QR code, and every page reconnects automatically if the connection drops. Opening `/room/<name>` joins directly as a guest in the browser's language, with no form.

**Hands-free microphone and voice-activity detection.** The first version needed a held button. We replaced it with a single-tap microphone and an automatic sentence cutter because holding a key during a meeting was unnatural. The segmenter is a pure function with its own unit tests; a browser without `AudioContext` falls back to tap-to-record.

**Speech to text.** Finished sentences (finals) are transcribed by Gemini `gemini-transcribe-1` when a key is configured (4 s timeout; after a failure the backend uses Whisper for 15 s before trying Gemini again). The team had observed about 60 % accuracy on real Turkish speech with Whisper `small`, which motivated this change (PR #83). The live partial captions always stay on Whisper, because they run about once a second and would exceed the Gemini free-tier rate (15 requests per minute). Whisper remains the local, key-free path: faster-whisper runs Whisper `small` on the CPU with greedy decoding for partials and beam size 5 plus a short meeting-vocabulary prompt for finals; on Apple Silicon it uses float32, elsewhere int8. The built-in voice-activity filter removes silence. Safari-style MP4 audio and Chrome WebM/Opus were both decoded in our integration test.

**Translation.** Two paths. The local path is NLLB-200 distilled 600M converted once to CTranslate2 int8 (about 600 MB on disk), four CPU threads, beam size 2; it needs no key and no internet (the plain transformers engine is a further fallback). When a Gemini key is configured, live translation goes through Gemini first (3 s deadline, short cool-down after a failure), because its wording is more accurate, and falls back to NLLB automatically if a call fails or times out. In our measurement the caption then arrives about 1.8 to 3.2 s after the sentence, slower than the 740 ms of the pure local path. The evaluation in section 5 measures the local NLLB path only; the Gemini path was measured in single runs (section 7).

**Rooms and live captions.** Speakers see the newest line large and older lines fading, a participant list with "who is speaking" indicators that appear before the caption arrives, adjustable caption size, search and copy, and an invite link. A meeting clock and keyboard shortcuts (Space for the microphone) round out the screen.

**Dubbing.** With "read translations aloud" on, each translated sentence is synthesised with ElevenLabs (Flash v2.5). Each speaker gets a distinct voice for the whole meeting, so the listener can tell who is talking without looking.

**Summary and live AI assistant.** The assistant is a persistent card at the bottom right of the room on desktop, always in view. At the end of the meeting every participant gets a summary and action items in their own language, from Gemini when a key is configured and from a rule-based extractive fallback otherwise (the screen says which one it is). During the meeting the card shows live notes, decisions and action items with owners, refreshed at most every 30 seconds (Gemini calls have hard deadlines and a back-off after a rate-limit answer, PR #66), and lets anyone ask a question about what was said so far.

**Stage, audience phones and reactions.** The stage page is a projector view with giant captions, two languages side by side, a QR code, and a live count of the audience per language. Audience members scan the QR code, choose a language and read along on their phones without installing anything; they cannot speak. They can tap emoji reactions, which the server batches every 250 ms for the stage. Translation still runs once per language, not once per viewer, so 80 or 300 phones cost almost nothing extra.

**Recap and downloads.** The end-of-meeting screen shows length, utterances, words, talk time per person, languages and pace, plus the summary. The transcript downloads as TXT, SRT or VTT in any meeting language; subtitle cues are timed from the room start so they line up with a recording.

**Camera video and live voice.** Speakers can switch on a camera, captured at 720p with a bitrate budget that is divided among the connected peers (PR #63). The room is video-first: on desktop the camera grid is the main element, captions sit in a lower-third band, and every tile carries a name and a microphone badge (PR #76). The speaker's video also appears on the stage (PR #71). Video travels peer to peer over WebRTC; the backend only relays offers, answers and ICE candidates and limits the number of cameras per room. In the last days a second, audio-only WebRTC mesh was added so that participants hear each other live (PR #82): it reuses the microphone stream, has a "Hear voices" toggle, and lowers the live voices while a translation is being read aloud. Stage and audience phones stay silent and never receive media.

**Languages and demo room.** German was the third language through the same pipeline; Spanish and French were added later (PR #75), so five languages work end to end. One bug found during testing was that the German summary used English keywords and listed "Ich will ..." as an action item; it now has its own list. The same PR added a saved, replayable demo room `canli-demo`: five virtual speakers (English, Turkish, German, Spanish, French) replay a 20-turn product-launch meeting in a loop with pre-computed captions and dubbing, so nothing depends on models, network or teammates. A later fix (PR #78) synchronised the demo audio with the captions and added a read-aloud toggle inside the room. Other late fixes improved the phone layout and contrast (PR #73) and made the assistant card float over the room instead of taking a column (PR #79).

### Screens

![Figure 2: Join screen with the live translation preview.](img/home.png)

![Figure 3: Meeting room in demo mode (scripted fake meeting, fake cameras). The newest caption is large, the dock holds microphone, camera, assistant and end-meeting controls.](img/room.png)

<div class="figrow">
<figure><img src="img/stage.png" alt="Stage"><figcaption>Figure 4: Stage (projector) with QR code.</figcaption></figure>
<figure class="narrow"><img src="img/phone.png" alt="Phone"><figcaption>Figure 5: Room at 390 px width.</figcaption></figure>
</div>

## 4. Model choices and why

| Part | Choice | Reasons | What we gave up |
| --- | --- | --- | --- |
| Speech to text | Gemini `gemini-transcribe-1` for finals, Whisper `small` through faster-whisper (CTranslate2) as local fallback and for partials | Gemini: far better Turkish on noisy clips than any Whisper size we could run (section 5.1), about 0.9 s per sentence, own free-tier quota. Whisper: open weights (MIT), multilingual, works offline, up to 4 times faster than the reference implementation | Gemini needs a key and internet and has a rate limit (15 requests per minute free); Whisper `medium` is more accurate than `small` but too slow on a laptop CPU |
| Translation | NLLB-200 distilled 600M through CTranslate2 int8, with Gemini as an optional higher-quality first choice and NLLB as automatic fallback | Covers 200 languages including Turkish and German, translates directly between any pair, small enough for a CPU, no per-request cost | The licence is CC-BY-NC 4.0 (fine for a course project, not for a commercial product); idioms and numbers are sometimes wrong |
| Summary, assistant, optional live translation | Gemini (free tier) with an extractive fallback | A language model writes much better summaries than rules; the fallback keeps the product working with no key | Needs an API key and internet; quota can run out, then the fallback answers |
| Dubbing | ElevenLabs Flash v2.5 | Low latency, multilingual voices | Paid service, needs a key; optional |
| Transport | WebSocket, JSON, base64 audio | One message type per step, no binary framing to get wrong; about 33 % more bytes, irrelevant for short Opus clips | Recognition is not truly streaming: partial captions re-transcribe the sentence so far about once a second |
| Camera video and live voice | WebRTC meshes (video and audio) | Peer to peer, no media server | Limited to a few cameras per room; echo without headphones |

**Speed work.** The first end-to-end build felt slow on a busy laptop. We measured the old set-up (plain transformers NLLB, Whisper beam 5, models loaded at first use) against the new one. Moving translation to CTranslate2 (int8, 4 threads, beam 2), decoding Whisper greedily in float32 on Apple Silicon, and loading both models at start-up cut the median from 2061 ms to 740 ms for a short sentence and the worst case from 5008 ms to 868 ms. We believe the main cause of the earlier spread was two CPU thread pools (torch and CTranslate2) competing inside one process; we did not isolate this further.

## 5. Evaluation

All numbers below are reproducible with the scripts in `backend/eval/` and come from `docs/EVALUATION.md`. The full method, the setup (Apple M4 Pro, 24 GB, CPU, faster-whisper 1.2.1, NLLB-600M, jiwer 4.0.0, sacrebleu 2.6.0) and the discussion are in that file.

**Honest caveat.** The WER and latency clips are 20 *synthetic* clips (10 Turkish, 10 English) made with macOS text-to-speech voices, not recordings of people. All Turkish clips use a single voice. The BLEU set has 30 sentence pairs with one reference each. One sentence can move a WER by several points. Treat every number as indicative, not final. Recordings of human voices by four teammates were planned but are not part of the measured results.

### 5.1 Speech recognition (WER) and translation (BLEU)

| Metric | Configuration | Result | Test set |
| --- | --- | --- | --- |
| WER, Turkish | Whisper `base` | 23.3 % | 10 synthetic clips |
| WER, Turkish | Whisper `small` | 15.6 % | 10 synthetic clips |
| WER, English | Whisper `base` | 10.5 % | 10 synthetic clips |
| WER, English | Whisper `small` | 11.4 % | 10 synthetic clips |
| BLEU, Turkish to English | NLLB-600M | 46.22 | 30 sentence pairs |
| BLEU, English to Turkish | NLLB-600M | 32.0 | 30 sentence pairs |

### 5.1.1 Speech recognition after the Gemini change (noisy clips)

After the team saw about 60 % accuracy on real Turkish speech with Whisper `small`, PR #83 compared engines on 72 new synthetic clips: 12 sentences in Turkish and English, each as a full sentence, a 2 to 3 s fragment and a variant with a pause in the middle, spoken by five macOS text-to-speech voices, mixed with pink noise at 10 dB signal-to-noise ratio and encoded as Opus WebM.

| Engine | WER all | Turkish | English | Full sentence | Fragment | Latency |
| --- | --- | --- | --- | --- | --- | --- |
| Whisper `small`, beam 1 (before) | 26.4 % | 57.1 % | 5.7 % | 23.7 % | 39.7 % | 0.74 s |
| Whisper `small`, beam 5, VAD, no conditioning | 23.9 % | 51.0 % | 5.7 % | 21.6 % | 36.4 % | 1.15 s |
| same plus meeting prompt | 22.9 % | 50.2 % | 4.6 % | 18.8 % | 34.7 % | 1.0 to 1.3 s |
| Whisper `medium` int8, beam 1, prompt | 15.1 % | 31.0 % | 4.4 % | 10.6 % | 33.9 % | 2.9 s |
| **Gemini `gemini-transcribe-1` (chosen)** | **9.2 %** | **15.9 %** | 4.6 % | 8.6 % | 12.4 % | 0.91 s |
| Gemini `gemini-3.1-flash-lite` (audio) | 8.5 % | 14.7 % | 4.4 % | 7.8 % | 9.1 % | 1.5 s |

This is a measured result with the same caveat as the other tables: the clips are synthetic speech, which is cleaner than a real mouth, so absolute numbers are optimistic and the ranking is what matters; the added noise makes them harder than the first table. Each configuration was run once. The team observed about 60 % accuracy on real Turkish speech with Whisper `small`, which motivated moving final transcription to Gemini; real-microphone accuracy after the change was not measured. A third model (`gemini-3.5-transcribe`) was dropped because 21 of its 72 requests were rate-limited. `gemini-transcribe-1` was chosen over `flash-lite` for equal accuracy within noise, lower latency and a separate free-tier quota.

The same PR measured the sentence-end pause on 24 clips with a natural pause of 450 to 900 ms inside the sentence: a 500 ms silence limit split all 24 wrongly, 700 ms split 16, 800 ms split 14, 900 ms split 9 and 1100 ms split none. The limit was set to 800 ms as a compromise, because partial captions fill the extra wait and the final caption appears 300 ms later than with 500 ms.

Turkish recognition is clearly worse than English, and Whisper `small` helps Turkish much more than English (the 11.4 % against 10.5 % English difference is within noise). Many errors are numerals written as digits against words, names ("Serenay", "Doruk") and word splits. A known stable error is "Bütçe" (budget), heard as "Büyükçe" in every run, so the demo script avoids it. English to Turkish scores lower than Turkish to English, which is typical for a morphologically rich target language.

### 5.2 Latency

The design target was a median of at most about 3000 ms from the server receiving a sentence to the last translation being sent (`timings_ms.total`).

| Configuration | p50 | p90 | Utterances |
| --- | --- | --- | --- |
| Whisper `base` + NLLB, first set-up | 732 ms | 812 ms | 60 |
| Whisper `small` + NLLB, first set-up | 1449 ms | 1648 ms | 60 |
| Before speed work (transformers, beam 5) | 2061 ms median, max 5008 ms | | 20 |
| After speed work (CTranslate2, greedy, warm-up) | 740 ms median, max 868 ms | | 20 |

The mean split for `small` was 1157 ms speech-to-text and 383 ms translation. A busy laptop (load average 4 to 10 from other processes) was used for all runs, so the numbers are pessimistic for that machine. The final integration run with all three languages (section 6) saw a median of 1.5 to 2.1 s per utterance and a first utterance of 7 to 14 s on a cold start, which is why the demo checklist warms the models up first. On the team's Windows laptop (i7, 16 GB) an early measurement gave a 4.3 s median, above the target; that machine was not re-measured after the speed work.

Not measured in the tables: browser recording and upload, real network paths, and several simultaneous speakers. Dubbing and Gemini timings from a single real-key run are given in section 7.

### 5.3 Audience load test

`backend/eval/run_load.py` opens a stage, two speakers and 80 viewer WebSockets (52 Turkish, 23 English, 5 German), sends six captions, and then has every viewer tap a reaction each second.

| Check | Mock models | Real models |
| --- | --- | --- |
| Viewers that missed, doubled or got a wrong-language caption | 0 | 0 |
| Spread between first and last viewer receiving one caption (median / max) | 4.4 / 5.2 ms | 1.3 / 1.5 ms |
| Reactions sent / received by the stage | 798 / 798 | 400 / 400 |
| Errors | 0 | 0 |

The 80 viewers add a few milliseconds, because translation runs per language and delivery is concurrent. The limit of this test is that client and server share one machine, so real phone networks are not included. The default limit is 300 viewers per room.

## 6. Testing

| Check | Result |
| --- | --- |
| Backend unit and integration tests (`MOCK_MODELS=1 pytest -q`) | 453 passed, 5 skipped (the skipped ones load real models and need `RUN_SLOW=1`); run on `main` at commit `be046c4` |
| Backend lint (`ruff check .`) | no findings at the last merged pull requests (CI) |
| Frontend tests (`npm test`, vitest) | 521 tests in 55 files passed |
| Frontend lint and production build | passed |
| Continuous integration (GitHub Actions) | three jobs on every pull request: backend, frontend, and a commit-message check |

Tests use mock models, so they download nothing and need no keys. Pure logic is tested directly (sentence segmenter, protocol validation, reactions, recap analytics, camera tile layout, room shortcuts).

**Final integration check with real models.** On a fresh clone, Whisper `small` and NLLB ran a three-person meeting (Turkish, English, German; Chromium twice and WebKit) for 15 utterances, four times in a row. All runs passed with no timeouts or errors; speech-to-text was exact on 14 of 15 sentences in every run, the one miss being the "Bütçe" sentence. The summary appeared within about 100 ms of pressing End on every screen, and the transcript downloaded in all three languages. The check found and fixed three bugs (German action items, tests reading a developer's `.env`, a missing `.env.local.example`). Its limit is that the audio came from text-to-speech played into a stubbed microphone, not from a person in a room; Chrome's real permission prompt and room noise were not exercised.

**Final check scope.** The real-model integration check above was run before the late features (Gemini translation, live partial captions, live voice, 5 languages, direct join); those are covered by the automated tests and by the single manual runs listed in section 7, not by that check.

**Several devices.** A Windows laptop plus an iPhone on mobile data joined one room through two Cloudflare tunnels (mock models), and subtitles flowed both ways (`docs/MULTI-DEVICE.md`).

## 7. Limitations and future work

- **Evaluation data.** The WER set is synthetic and small, with one Turkish voice; a set of recorded human speech is the most valuable missing piece. BLEU uses 30 sentences and one reference.
- **Real-key tests are light.** On 2026-12-18 the team ran the real services once through the real backend: ElevenLabs dubbing end to end (6 dubbed clips, caption about 0.75 s and dubbed audio about 1.3 s after the sentence was sent, two distinct voices) and Gemini (`gemini-3.1-flash-lite`, with hard deadlines and backoff from PR #66): end-of-meeting summary in Turkish and English in about 6 to 7 s, live notes in about 4 s, assistant answers in about 3 to 4 s, with a fast extractive or failed-answer fallback when the quota is exceeded. These are single runs on one machine, not a measured benchmark, and they are not part of the evaluation tables.
- **Real microphone and live voice.** No automated test used a real microphone or a noisy room. Live voice (PR #82) was verified with two headless Chrome instances (inbound audio packets and level rose while the microphone was on), not with two people in different rooms. Echo between a speaker and an open microphone is a known risk, which is why the guidance is to use headphones. The camera scenarios of `docs/CAMERA-CHECK.md` are marked as not tested on physical devices.
- **Latency is per sentence.** The final caption and its translation appear after the speaker pauses (800 ms). Partial captions (Whisper) give early feedback in the speaker's own language only; a measured run with real models, before the Gemini change and with the then 500 ms pause, showed the first partial about 1.8 s after speech start and the final caption about 1.8 to 2.3 s after speech end (3 sentences, one machine). Cold start of the models takes 7 to 14 s (warm-up at start-up hides this).
- **No persistence or accounts.** Rooms vanish when the backend restarts; anyone who knows a room name can join. A room whose meeting has ended refuses new joins.
- **Subtitle accuracy.** The team observed about 60 % accuracy on real Turkish speech with Whisper `small`, which motivated moving final transcription to Gemini; real-microphone accuracy after the change was not measured. All tables describe synthetic speech and should not be read as real-world accuracy. Spanish and French were not covered by the WER and BLEU measurements at all, and Gemini transcription depends on a key, internet access and a free-tier rate limit (Whisper takes over when it fails).
- **Translation quality.** NLLB sometimes mistranslates domain words ("slides" became "Diagramme" in German) and renders numbers as digits; a larger model or a glossary would help.
- **Camera mesh.** Peer-to-peer video limits the number of cameras per room; crossing strict networks needs a TURN relay (configurable, not set up).
- **Future work.** Translating partial captions, a speaker-aware glossary, a hosted deployment, on-device models for phones, and a recorded human-voice evaluation set.

<div class="keep" markdown="1">

## 8. Team contributions

Work was divided by task in `docs/PLAN.md`. The list below comes from task owners and from who authored each merged pull request and commit (75 merged pull requests in total at the time of writing); it is factual and not a ranking. The plan's owner column was not a strict allocation, and in the last days any open task was picked up by whoever was available.

| Member | Main contributions |
| --- | --- |
| Alparslan Kılınç | Repository, CI and commit rules; backend skeleton, rooms, WebSocket endpoint, speech-to-text and translation wiring, transcripts, summary; the evaluation scripts, report and final integration check; demo script; hands-free microphone, home and room redesign, faster translation, stage mode, audience phones with QR, reactions, highlights, recap analytics; review and integration of team pull requests; later work: live partial captions, Gemini translation with NLLB fallback and Gemini deadlines, 720p camera and per-peer bitrate, video-first layout, stage video, five languages with the recorded demo room, UX fixes, the assistant corner card, the one-command demo start, one-click join and live voice. 49 of the 75 merged pull requests (about two thirds; many of them integration and documentation work) |
| Semiha Çıtırkı | Visual polish (T-21), third language German (T-22), subtitle file download in SRT and VTT (T-47), live meeting clock (T-48); 5 merged PRs (#11, #13, #51, #52, #54) |
| Serenay Kumandaveren | BLEU script and sentence set (T-27), invite-link copy, live subtitle search, filter and line copy, recap export as Markdown, meeting timer pill, shortcuts dialog and focus mode, mobile dock fixes; 7 merged PRs (#15, #29, #30, #31, #53, #55, #57) |
| Zerda Güngör | Multi-device test over tunnels (T-33), live AI assistant panel (T-41), "who is talking" indicators (T-42), dubbing with a distinct voice per speaker (T-45), caption size control, summary failure labelling; 8 merged PRs (#24, #25, #32, #33, #38, #42, #43, #46) |
| Doruk Bayram Kılıç | Text-to-speech: synthesizer interface and ElevenLabs implementation (T-23), wiring of the `tts` flag and audio messages (T-24), read-aloud toggle and playback in the frontend (T-25); 3 merged PRs (#16, #17, #18) |
| Yiğit Burak Çetin | Frontend error handling and reconnect (T-20), camera signaling and WebRTC mesh engine (T-49), meeting-room camera UI (T-50); 3 merged PRs (#10, #60, #62) |

</div>

## 9. How to run and live demo

The repository is `github.com/metaxylen/seng481-voice-meeting-assistant`; `README.md` has the full set-up.

1. **Start everything with one command.** From the repository root on `main`, run `scripts/demo.sh`. It starts the backend with the real models (restarting it if it crashes), the production frontend, a same-origin proxy and a public Cloudflare tunnel, then prints the room links and a QR code. `scripts/demo.sh --local` serves the same pages on the local network (laptop and phones on the same Wi-Fi), and `MOCK_MODELS=1 scripts/demo.sh` is a dry run with fake models. Python 3.11+ and Node 20+ are needed; Gemini and ElevenLabs keys are optional.
2. **Join.** Speakers open the public address, or go straight to `/room/<name>` to join as a guest in one click. The projector shows `/room/<name>/stage`, and the audience opens `/listen/<name>` from the QR code.
3. **Demo script.** (a) Two speakers in different languages talk; each reads the other's words in their own language while a partial caption appears. (b) The stage shows two languages and the audience phones follow along and send reactions. (c) Cameras and live voice are switched on. (d) The AI assistant card shows notes and answers a question. (e) End the meeting for the summary in each language, the recap and the subtitle downloads.
4. **Fallbacks.** The room `canli-demo` replays a recorded five-language meeting with no models or network needed (open the home page and choose "Watch a live demo"); the script falls back to local mode if the tunnel does not come up, and speaker pages reconnect by themselves. The full timed script and checklist are in `docs/DEMO.md`.

## 10. Use of AI tools

The team used AI coding agents throughout the project. Most of the code, tests and documents in the repository were written by AI agents that team members directed, started from a written plan, and then reviewed and corrected. The repository contains an `AGENTS.md` operating manual and task descriptions written for such agents. Every task ended in a pull request with evidence (test output, screenshots) and CI had to pass; commits carry the identity of the team member who made them. The models at the heart of the product (Whisper, NLLB, Gemini, ElevenLabs) are described in sections 3 and 4. This report, the architecture figure and the Word version were produced with the help of an AI agent from the project's own documents, merged pull requests and test runs, and checked against the repository; the figures in it are copied from those sources, not generated by the agent.

## 11. References

1. Radford, A., Kim, J. W., Xu, T., Brockman, G., McLeavey, C., Sutskever, I. Robust Speech Recognition via Large-Scale Weak Supervision (Whisper), 2022. https://arxiv.org/abs/2212.04356
2. NLLB Team. No Language Left Behind: Scaling Human-Centered Machine Translation, 2022. https://arxiv.org/abs/2207.04672
3. NLLB-200 distilled 600M model card. https://huggingface.co/facebook/nllb-200-distilled-600M
4. SYSTRAN. faster-whisper. https://github.com/SYSTRAN/faster-whisper
5. OpenNMT. CTranslate2. https://github.com/OpenNMT/CTranslate2
6. Post, M. A Call for Clarity in Reporting BLEU Scores (sacreBLEU), 2018. https://aclanthology.org/W18-6319/
7. jiwer, word error rate library. https://github.com/jitsi/jiwer
8. FastAPI documentation, WebSockets. https://fastapi.tiangolo.com/advanced/websockets/
9. Next.js documentation. https://nextjs.org/docs
10. MDN Web Docs: MediaRecorder, AnalyserNode, WebRTC API. https://developer.mozilla.org/
11. Google AI for Developers, Gemini API. https://ai.google.dev/gemini-api/docs
12. ElevenLabs documentation. https://elevenlabs.io/docs
13. Project documents in the repository: `docs/DESIGN.md`, `docs/EVALUATION.md`, `docs/FINAL-CHECK.md`, `docs/MULTI-DEVICE.md`, `docs/TECH-NOTES.md`, `docs/DEMO.md`.
