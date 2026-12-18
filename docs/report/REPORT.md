<div class="title-page">
<p class="course">SENG 481 Introduction to Generative AI</p>
<h1 class="doc-title">Voice Translation Meeting Assistant</h1>
<p class="subtitle">Live translated subtitles for multilingual meetings, built from open speech and translation models</p>
<p class="topic">Assigned topic P01: voice translation assistant (meeting assistant)</p>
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

In multilingual meetings and classes, people who do not share a language either rely on an interpreter, wait for translations after the fact, or miss the content. Existing live-caption tools mostly show captions in one language, sit behind accounts, paid tiers or installed apps, and do not serve a room with a projector and an audience. Our team of six built a browser meeting room in which every participant speaks their own language and reads live subtitles in theirs, with no account and no installation for the audience. Speech is cut into sentences in the browser, transcribed with Gemini (Whisper as the local fallback), translated once per target language with Gemini or Meta's NLLB-200, and delivered to all readers at the same moment, in five languages (Turkish, English, German, Spanish, French). Around this core we added a projector stage, audience phones that join by QR code, emoji reactions, a live AI assistant with notes and a summary, optional dubbing with ElevenLabs, peer-to-peer video and live voice, and a recorded demo room.

On our test sets, Gemini lowered the Turkish word error rate on noisy speech from 50.2 % (Whisper `small`) to 15.9 %. The fully local pipeline answers in a median of 0.74 s; with Gemini the caption arrives in about 2 to 3 s; 80 simulated phones received every caption correctly. The evaluation data are small and mostly synthetic, and the last real-model end-to-end run predates the final Gemini, partial-caption and five-language changes; both limits are stated where they matter.

## 1. Problem, gap and contribution

**Problem.** People who do not share a language still have to sit in the same meeting or class, and subtitles in a language they do not speak do not help.

**Gap.** Human interpreters are expensive and slow to arrange. Consumer translation apps work on one phone and one pair of people. Video-call captions are tied to one platform, show one language at a time, and translated captions are typically limited to paid plans or a short list of languages. Note-taking services such as Otter transcribe a meeting but are not built for a whole room reading in different languages. None of these treats a room, a projector and an audience of phones as one translated session.

**Our solution.** A web app where each participant picks a language, speaks normally, and reads everyone else in their own language within seconds. The audience joins by QR code without an account or install, a projector view shows two languages, and a recap with a summary and action items follows the meeting.

**Contribution.** (1) An end-to-end pipeline that combines cloud models for accuracy with local open models as automatic fallback. (2) A design that translates once per language, so 80 or more phones cost almost nothing. (3) A measured comparison of Whisper and Gemini for noisy Turkish speech. (4) A complete, demo-ready system that survives network or model failure through a recorded demo room.

**Goals.** Everyone reads in their own language; a sentence reaches readers within about 3 s on a laptop; the same meeting works on a projector and on 80 phones; the room offers transcript, summary and recap afterwards; and quality is measured with scripts that live in the repository.

**Related work.** Commercial meeting tools offer live captions and, in some paid tiers, translated captions; they typically require accounts and do not target a shared room plus audience phones. Transcription services such as Otter produce notes for one meeting language, Google Translate offers a conversation mode for two people on one phone, and interpreting services such as Interprefy and KUDO use human interpreters for large events. The models we build on are Whisper for speech recognition [1], NLLB-200 for translation [2] and Gemini for transcription, translation and summaries [11]. Our work is the integration, the room-level design and the measurements, not a new model.

## 2. System architecture

One FastAPI backend process and one Next.js frontend. Each participant keeps one WebSocket open to the backend; there is no queue and no database, and rooms live in memory. Design principles: one WebSocket with JSON messages and base64 audio (one message type per step, no binary framing to get wrong); translate once per target language, however many people read it; every cloud model has a local fallback. Figure 1 shows the data paths, including the optional Gemini and ElevenLabs services and the peer-to-peer media meshes.

![Figure 1: System architecture. Solid arrows are the caption path, dashed grey arrows are optional services, the blue dashed line is peer-to-peer camera video and live voice.](architecture.svg)

**Life of one sentence.** (1) The participant taps the microphone once; the browser keeps the stream open. (2) A segmenter reads the signal level every 50 ms, learns the room noise in the first 300 ms, starts a sentence when the level rises above 2.5 times the noise and ends it after 800 ms of quiet; clips shorter than 400 ms are dropped and a short pre-roll keeps the first syllable. (3) While the person is still speaking, the browser sends the audio so far about once a second as a `partial_audio` message and the backend answers with a dim, italic partial caption in the speaker's own language (never translated or stored); the final clip is sent as one `utterance` message and replaces it. (4) The backend transcribes the final clip, sends the speaker a `transcript` message, and (5) for each distinct target language among the other readers runs the translator once. (6) It sends one `translation` message per reader, concurrently, with the timings of each stage, and stores the line in the transcript. The message protocol is specified in `docs/DESIGN.md` section 6 and covered by protocol tests on both sides.

## 3. Components

**Hands-free microphone.** One tap opens the microphone and the segmenter cuts sentences on its own (a held button was unnatural in a meeting). The segmenter is a pure function with its own unit tests; a browser without `AudioContext` falls back to tap-to-record.

**Speech to text.** Finished sentences are transcribed by Gemini `gemini-transcribe-1` when a key is configured (4 s timeout; after a failure Whisper takes over for 15 s). Partial captions always use Whisper, because they run about once a second and would exceed the Gemini free-tier rate (15 requests per minute). Whisper `small` runs on the CPU through faster-whisper with a short meeting-vocabulary prompt, beam size 5 for finals and greedy decoding for partials. The reason for Gemini is measured in section 5.1.

**Translation.** The local path is NLLB-200 distilled 600M converted to CTranslate2 int8 (about 600 MB, four CPU threads, beam size 2); it needs no key and no internet. With a Gemini key, translation goes through Gemini first (3 s deadline, short cool-down after a failure) because its wording is more accurate, and falls back to NLLB automatically.

**Rooms and captions.** The newest line is large and older lines fade; the participant list shows who is speaking before the caption arrives; caption size, search, copy, invite link, meeting clock and keyboard shortcuts are included. The room is video-first on desktop: cameras (720p with a per-peer bitrate budget) form the main grid, captions sit in a lower-third band, and every tile carries a name and a microphone badge. Video and live voice between participants travel peer to peer over two WebRTC meshes; the backend only relays offers, answers and ICE candidates. The stage and audience phones never receive media.

**Stage, audience and reactions.** The stage is a projector view with giant captions, two languages side by side, a QR code, a live audience count and the speaker's video. Audience members scan the QR code, pick a language and read along on their phones; they cannot speak but can tap emoji reactions, which the server batches every 250 ms. Translation runs once per language, so 80 or 300 phones cost almost nothing extra.

**AI assistant, summary and recap.** A floating card in the room shows live notes, decisions and action items with owners (refreshed at most every 30 s) and answers questions about what was said so far. At the end every participant gets a summary and action items in their own language, from Gemini when a key is configured and from a rule-based extractive fallback otherwise (the screen says which). The recap shows length, words, talk time per person, languages and pace; the transcript downloads as TXT, SRT or VTT in any meeting language.

**Dubbing and demo room.** With "read translations aloud" on, each translated sentence is synthesised with ElevenLabs Flash v2.5, one distinct voice per speaker. A saved room, `canli-demo`, replays a 20-turn product-launch meeting in five languages with pre-computed captions and dubbing, so the demo never depends on models, network or teammates. `/room/<name>` joins in one click as a guest.


![Figure 2: Meeting room: a partial caption (dim) under the speaker, the final translated caption large, microphone badges, and the AI assistant card with live notes at the bottom right.](img/room.png)

<div class="figrow">
<figure><img src="img/stage.png" alt="Stage"><figcaption>Figure 3: Stage (projector view): two languages, audience count per language, reactions and QR code.</figcaption></figure>
<figure class="narrow"><img src="img/phone.png" alt="Phone"><figcaption>Figure 4: Audience phone.</figcaption></figure>
</div>

![Figure 5: Recap after the meeting: summary, action items, statistics and downloads.](img/recap.png)

## 4. Models and design choices

| Part | Choice | Reasons | What we gave up |
| --- | --- | --- | --- |
| Speech to text | Gemini `gemini-transcribe-1` for finals; Whisper `small` through faster-whisper as local fallback and for partials | Gemini: far better Turkish on noisy clips than any Whisper size we could run, about 0.9 s per sentence, own free-tier quota. Whisper: open weights (MIT), multilingual, works offline | Gemini needs a key, internet and has a rate limit; Whisper `medium` is more accurate than `small` but too slow on a laptop CPU |
| Translation | NLLB-200 distilled 600M through CTranslate2 int8, with Gemini as optional first choice and NLLB as automatic fallback | 200 languages including Turkish and German, direct between any pair, small enough for a CPU, no per-request cost | Licence CC-BY-NC 4.0 (non-commercial); idioms and numbers are sometimes wrong |
| Summary, assistant, optional translation | Gemini (free tier) with an extractive fallback | A language model writes much better summaries than rules; the fallback keeps the product working with no key | Needs a key and internet; quota can run out |
| Dubbing | ElevenLabs Flash v2.5 | Low latency, multilingual voices | Paid, needs a key; optional |
| Transport | WebSocket, JSON, base64 audio | One message type per step; about 33 % more bytes, irrelevant for short Opus clips | Not truly streaming: partial captions re-transcribe the sentence so far about once a second |
| Camera and voice | WebRTC meshes | Peer to peer, no media server | Few cameras per room; echo without headphones |

**Speed work.** Moving translation to CTranslate2 (int8, 4 threads, beam 2), decoding Whisper greedily in float32 on Apple Silicon and loading both models at start-up cut the median for a short sentence from 2061 ms to 740 ms (Table 3).

## 5. How we use generative AI

Four Gemini calls and one Whisper prompt carry the product. Prompts are shortened here; the full text is in `backend/app/translate.py`, `stt.py`, `summary.py` and `assistant.py`.

| Task | Model | Prompt (shortened) |
| --- | --- | --- |
| Translation | Gemini `gemini-3.1-flash-lite`, fallback NLLB-200 | "You translate live meeting speech from {source}. Translate the sentence into these languages: {targets}. Keep names, numbers and meaning exact; keep every sentence, do not add or drop anything; use natural spoken style. Reply with a JSON object whose keys are the language codes." |
| Final transcription | Gemini `gemini-transcribe-1`, fallback Whisper `small` | "Transcribe this {language} speech from a live meeting exactly as spoken. Use correct spelling and punctuation. Meeting words such as sprint, backend, deploy and API may appear. Reply with only the transcript. If there is no clear speech, reply with nothing." |
| Whisper initial prompt | Whisper `small` | A vocabulary line per language, for example "Meeting, sprint, backend, frontend, deploy, API, database, budget, customer, AI." Whisper reads it as what was said before, which nudges spelling towards meeting terms. |
| Live notes | Gemini | "You take live notes for a meeting that is still going on. ... For each language give a summary in 2 to 4 short sentences, the decisions made, and the action items with owner, task and due date. Only include what was actually said. Answer with JSON only." |
| Answers | Gemini | "You answer questions about a meeting that is still going on, using only the transcript below. ... Answer in {language}, in one to three short sentences. If the transcript does not answer the question, say so plainly; do not guess." |
| Summary | Gemini | "Summarize this meeting transcript in {language} in a few short sentences, then list the action items as bullet points. Answer in exactly this format: SUMMARY: ... ACTION ITEMS: - ..." |

Why each model: Gemini is used where accuracy and wording matter and a hosted model is acceptable (transcription, translation, summaries, notes); Whisper and NLLB exist so the product still works with no key, no internet or an exhausted quota; ElevenLabs is used only for dubbing. Constraints in the prompts (answer only from the transcript, "say so plainly", exact names and numbers) are there to limit hallucination, and each call has a hard deadline with a fallback (section 3).

## 6. Evaluation

All numbers are reproducible with the scripts in `backend/eval/` and come from `docs/EVALUATION.md`, except where marked. Setup: Apple M4 Pro, 24 GB, CPU only, faster-whisper 1.2.1, jiwer 4.0.0, sacrebleu 2.6.0. **Caveat.** The WER and latency clips are 20 synthetic clips (10 Turkish, 10 English) made with macOS text-to-speech voices, with a single Turkish voice; the BLEU set has 30 sentence pairs with one reference. One sentence can move a WER by several points, so every number is indicative. Each configuration was run once.

### 6.1 Speech recognition and translation quality

*Table 1: WER and BLEU on the original test sets (Whisper beam 5, int8; NLLB transformers fp32, the original engine).*

| Metric | Configuration | Result | Test set |
| --- | --- | --- | --- |
| WER, Turkish | Whisper `base` | 23.3 % | 10 synthetic clips |
| WER, Turkish | Whisper `small` | 15.6 % | 10 synthetic clips |
| WER, English | Whisper `base` | 10.5 % | 10 synthetic clips |
| WER, English | Whisper `small` | 11.4 % | 10 synthetic clips |
| BLEU, Turkish to English | NLLB-600M, transformers fp32 | 46.22 | 30 sentence pairs |
| BLEU, English to Turkish | NLLB-600M, transformers fp32 | 32.0 | 30 sentence pairs |

The shipped CTranslate2 int8 beam-2 engine scored 44.89 (Turkish to English) and 33.4 (English to Turkish); differences of 1 to 2 BLEU on 30 sentences are noise. Turkish is recognised worse than English, and English to Turkish translates worse than the reverse, which is typical for a morphologically rich language. Many errors are numerals written as digits, names and word splits; "Bütçe" (budget) is a known stable error.

**Speech recognition on noisy clips.** The team observed about 60 % accuracy on real Turkish speech with Whisper `small`, which motivated moving final transcription to Gemini. We compared engines on 72 new synthetic clips (12 sentences in Turkish and English, each as a full sentence, a 2 to 3 s fragment and a variant with a mid-sentence pause; five macOS voices; pink noise at 10 dB signal-to-noise ratio; Opus WebM).

*Table 2: WER on 72 noisy synthetic clips.*

| Engine | WER all | Turkish | English | Full sentence | Fragment | Latency |
| --- | --- | --- | --- | --- | --- | --- |
| Whisper `small`, beam 1 (before) | 26.4 % | 57.1 % | 5.7 % | 23.7 % | 39.7 % | 0.74 s |
| Whisper `small`, beam 5, VAD, no conditioning | 23.9 % | 51.0 % | 5.7 % | 21.6 % | 36.4 % | 1.15 s |
| same plus meeting prompt | 22.9 % | 50.2 % | 4.6 % | 18.8 % | 34.7 % | 1.0 to 1.3 s |
| Whisper `medium` int8, beam 1, prompt | 15.1 % | 31.0 % | 4.4 % | 10.6 % | 33.9 % | 2.9 s |
| **Gemini `gemini-transcribe-1` (chosen)** | **9.2 %** | **15.9 %** | 4.6 % | 8.6 % | 12.4 % | 0.91 s |
| Gemini `gemini-3.1-flash-lite` (audio) | 8.5 % | 14.7 % | 4.4 % | 7.8 % | 9.1 % | 1.5 s |

`gemini-3.5-transcribe` was dropped because 21 of its 72 requests were rate-limited; `gemini-transcribe-1` was chosen over `flash-lite` for equal accuracy within noise, lower latency and its own free-tier quota. The same PR measured the sentence-end pause on 24 clips with a natural pause of 450 to 900 ms inside the sentence: 500 ms split all 24 wrongly, 700 ms 16, 800 ms 14, 900 ms 9, 1100 ms none. We set 800 ms, because partial captions fill the extra wait.

### 6.2 Latency

The design target was a median of at most about 3000 ms from the server receiving a sentence to the last translation being sent.

*Table 3: Server-side latency per sentence (local models, busy laptop, load average 4 to 10).*

| Configuration | p50 | p90 | Utterances |
| --- | --- | --- | --- |
| Whisper `base` + NLLB, first set-up | 732 ms | 812 ms | 60 |
| Whisper `small` + NLLB, first set-up | 1449 ms | 1648 ms | 60 |
| Before speed work (transformers, beam 5) | 2061 ms median, max 5008 ms | | 20 |
| After speed work (CTranslate2, greedy, warm-up) | 740 ms median, max 868 ms | | 20 |

With Whisper `small` the mean split was 1157 ms speech-to-text and 383 ms translation. The 740 ms is the fully local path; with Gemini transcription and translation, single real-key runs showed captions about 1.8 to 3.2 s after the sentence. A first utterance on a cold start takes 7 to 14 s, which is why start-up warms the models. An early measurement on a Windows laptop (i7, 16 GB) gave a 4.3 s median and was not repeated after the speed work.

### 6.3 Audience load test

`backend/eval/run_load.py` opens a stage, two speakers and 80 viewer WebSockets (52 Turkish, 23 English, 5 German), sends six captions and has every viewer tap a reaction each second.

*Table 4: 80-viewer load test (client and server on one machine).*

| Check | Mock models | Real models |
| --- | --- | --- |
| Viewers that missed, doubled or got a wrong-language caption | 0 | 0 |
| Spread between first and last viewer receiving one caption (median / max) | 4.4 / 5.2 ms | 1.3 / 1.5 ms |
| Reactions sent / received by the stage | 798 / 798 | 400 / 400 |
| Errors | 0 | 0 |

The default limit is 300 viewers per room. Real phone networks are not included in this test.

### 6.4 Automated tests

| Check | Result |
| --- | --- |
| Backend (`MOCK_MODELS=1 pytest -q`) | 453 passed, 5 skipped (they load real models and need `RUN_SLOW=1`); run on `main` at commit `dab356b` |
| Frontend (`npm test`, vitest) | 521 tests in 55 files passed |
| Lint, production build, CI | backend, frontend and commit-message jobs on every pull request, green at the last merged pull requests |

Tests use mock models, so they need no downloads and no keys. A real-model integration check (Whisper `small` and NLLB, a three-person meeting in Turkish, English and German, Chromium twice and WebKit, 15 utterances, four runs) passed with no timeouts; speech-to-text was exact on 14 of 15 sentences in every run, and the check found and fixed three bugs. It predates the Gemini transcription and translation, partial captions, live voice, the five languages and direct join; those are covered by automated tests and single manual runs. A Windows laptop and an iPhone on mobile data also joined one room through Cloudflare tunnels (`docs/MULTI-DEVICE.md`).

## 7. Limits, ethics and future work

**What the system does not solve.** Recognition is not truly streaming: the translated caption appears after the speaker pauses (800 ms of quiet plus processing), and partial captions exist only in the speaker's own language. Machine translation can be wrong, especially numbers, names and domain words (NLLB turned "slides" into "Diagramme" in German). Real-microphone accuracy after the Gemini change was not measured, no automated test used a real microphone or a noisy room, and live voice was verified only with two headless Chrome instances, not two people in different rooms. Camera scenarios are marked not tested on physical devices in `docs/CAMERA-CHECK.md`. Spanish and French were not covered by the WER and BLEU measurements. Rooms live in one process in memory, so a restart empties them and scale beyond a classroom was not tested; the peer-to-peer meshes limit cameras per room, and crossing strict networks needs a TURN relay we did not set up. Echo between an open microphone and loudspeakers is a known risk; we recommend headphones.

**Real-key runs.** On 2026-12-18 we ran the real services once through the real backend: ElevenLabs dubbing end to end (6 clips, caption about 0.75 s and dubbed audio about 1.3 s after the sentence) and Gemini (`gemini-3.1-flash-lite`): summary in 6 to 7 s, live notes in about 4 s, answers in 3 to 4 s, with a fast fallback when the quota is exceeded. These are single runs on one machine, not a benchmark.

**Privacy, consent and cost.** With Gemini or ElevenLabs keys configured, meeting audio and text are sent to those providers; without keys everything stays on the machine (Whisper, NLLB). The server keeps rooms and transcripts in memory only and has no accounts, so nothing persists after a restart, but anyone who knows a room name can join. Participants should be told that the meeting is transcribed and translated. Because machine translation can mislead, important decisions should be checked against the original-language caption. Cloud use is limited by free-tier quotas (Gemini 15 requests per minute), ElevenLabs is a paid service, and the NLLB licence is non-commercial. Dubbing uses synthetic voices chosen per speaker; there is no voice cloning.

**Future work.** Translating partial captions, a speaker-aware glossary, a recorded human-voice evaluation set, a hosted deployment and on-device models for phones.

## 8. Team contributions

Work was divided by task in `docs/PLAN.md`. The list comes from task owners and from the author of each merged pull request (78 merged in total; 52 by Alparslan Kılınç, many of them integration and documentation work); it is factual and not a ranking. The plan's owner column was not a strict allocation, and in the last days any open task was picked up by whoever was available.

| Member | Main contributions |
| --- | --- |
| Alparslan Kılınç | Repository, CI and commit rules; backend core (rooms, WebSocket, STT and translation wiring, transcripts, summary); evaluation scripts and final integration check; hands-free microphone, room redesign, stage, audience phones, reactions, recap; later Gemini transcription and translation, partial captions, video layout, live voice, demo room, review and integration of team pull requests |
| Semiha Çıtırkı | Visual polish (T-21), German as third language (T-22), SRT and VTT download (T-47), meeting clock (T-48); 5 merged PRs (#11, #13, #51, #52, #54) |
| Serenay Kumandaveren | BLEU script and sentence set (T-27), invite link, subtitle search and copy, recap export, timer pill, shortcuts dialog, mobile dock fixes; 7 merged PRs (#15, #29, #30, #31, #53, #55, #57) |
| Zerda Güngör | Multi-device test over tunnels (T-33), live AI assistant panel (T-41), "who is talking" indicators (T-42), dubbing with a distinct voice per speaker (T-45), caption size control; 8 merged PRs (#24, #25, #32, #33, #38, #42, #43, #46) |
| Doruk Bayram Kılıç | Text-to-speech: synthesizer interface and ElevenLabs implementation (T-23), `tts` flag and audio messages (T-24), read-aloud toggle and playback (T-25); 3 merged PRs (#16, #17, #18) |
| Yiğit Burak Çetin | Frontend error handling and reconnect (T-20), camera signaling and WebRTC mesh engine (T-49), meeting-room camera UI (T-50); 3 merged PRs (#10, #60, #62) |

## 9. How to run and live demo

`README.md` has the full set-up and `docs/DEMO.md` the timed script and checklist. In short: run `scripts/demo.sh` from the repository root (backend with real models, production frontend, public tunnel, room links and QR code); `--local` serves the local network and `MOCK_MODELS=1` is a dry run. Speakers open the public address or `/room/<name>`, the projector shows `/room/<name>/stage`, and the audience scans the QR code for `/listen/<name>`. If models or network fail, the room `canli-demo` replays a recorded five-language meeting.

## 10. Use of AI tools

The team used AI coding agents throughout the project. Most of the code, tests and documents in the repository were written by AI agents that team members directed, started from a written plan, and then reviewed and corrected. The repository contains an `AGENTS.md` operating manual and task descriptions written for such agents. Every task ended in a pull request with evidence (test output, screenshots) and CI had to pass; commits carry the identity of the team member who made them. The models inside the product are described in sections 3 to 5. This report, its architecture figure and the Word version were produced with the help of an AI agent from the project's documents, merged pull requests and test runs, and checked against the repository.

## 11. Conclusion

We set out to let people in one room speak their own language and read each other's in theirs, and the system does this for five languages with account-free audience phones and a projector view. Fully local open models are fast enough (median 0.74 s) but weak on noisy Turkish; Gemini transcription cut that error by about two thirds at the cost of a key, internet and a rate limit, and combining both with automatic fallback gave the best trade-off. The evidence is limited: small, mostly synthetic test sets, no recorded human-voice evaluation and no real-microphone user study. Meeting audio goes to cloud services when keys are set, which needs consent. Next steps are translating partial captions, a recorded human-voice evaluation set and a hosted deployment. All six members contributed as listed in section 8.

## 12. References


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
