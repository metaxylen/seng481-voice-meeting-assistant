# MVP integration check (T-15)

> **Note (2026-12-17):** this record predates the hands-free microphone (T-35, 2026-12-15). "Push-to-talk", "press" and "release" below mean the old hold-to-talk button; the app now listens after one tap and cuts sentences after a pause. The results are not re-measured.

## Setup

| Item | Value |
| --- | --- |
| Date | 2026-12-06 |
| Machine | Apple M4 Pro, 24 GB RAM (`sysctl -n machdep.cpu.brand_string`, `hw.memsize`) |
| OS | macOS 27.2.1; Chrome 158 (the shared automation browser); Node 22; Python 3.11 |
| Speech-to-text | faster-whisper 1.2.1, model `small`, `cpu`, `int8` (`WHISPER_MODEL=small`) |
| Translation | `facebook/nllb-200-distilled-600M` on `cpu` (transformers 5.26.0, torch 2.15.0) |
| Config | `MOCK_MODELS=0`, no ElevenLabs or Gemini key, `MODEL_CONCURRENCY=1`; backend on port 8100, frontend (`npm run dev`, not demo mode) on port 3100 |
| Room | `demo`; Serenay (Turkish) and Doruk (English), each in its own browser tab |

## How the audio was produced (read this first)

Nobody spoke into a microphone in this run. The speech is macOS text-to-speech (voice `Yelda` for Turkish, `Samantha` for English) rendered to 48 kHz stereo WAV files. The WAV is **injected in place of the hardware microphone: `navigator.mediaDevices.getUserMedia` is replaced in the page** with a function that plays the sentence through an `AudioContext` and returns the resulting `MediaStream`. Playback starts when the app requests the stream, so every push-to-talk press records its sentence from the start.

Why: Chrome's fake-capture flags (`--use-fake-device-for-media-stream`, `--use-file-for-fake-audio-capture`) hung on `getUserMedia({audio:true})` on this machine, because macOS asked for microphone permission for the automation host and nobody could grant it. The prompt was not touched.

Everything after the stream is the real application: the app's own `MediaRecorder` (`audio/webm;codecs=opus`), base64 encoding, the WebSocket, `process_utterance`, faster-whisper `small`, NLLB, the second tab. Push-to-talk was held for the sentence length plus a short margin (the pointer events were dispatched in the page, because a background tab does not process CDP mouse input). Timings come from the real WebSocket frames (`timings_ms` of the `translation` message), read through CDP `Network.webSocketFrameReceived`. Both tabs were also checked in the DOM: the speaker's tab showed the `transcript` text and the listener's tab showed the `translation` text in every row.

This is a test of the pipeline, not of human speech: TTS audio is clean, so recognition quality here is better than with a real voice in a real room. See the "Human-voice run" section below.

## Ten sentences

Latency column: `timings_ms.total` from the `translation` message (server receives `utterance` until the translations are sent), with `stt` and `translate` in the last column. A warm-up utterance was sent first and is not in the table.

| # | Lang | Said | Whisper heard (speaker saw) | Other window saw | Total ms | stt / translate ms |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | tr | Merhaba, toplantıyı başlatalım. | Merhaba, toplantıyı başlatalım. | Hey, let's get this meeting started. | 20710 | 3833 / 16873 |
| 2 | tr | Bu hafta raporu bitirmemiz gerekiyor. | Bu hafta raporu bitirmemiz gerekiyor. | We need to finish the report this week. | 9970 | 1860 / 8109 |
| 3 | tr | Sunumu yarın sabah dokuzda yapacağız. | Sunumu yarın sabah 9'da yapacağız. | We'll have the presentation tomorrow at 9:00. | 9724 | 1605 / 8118 |
| 4 | tr | Bütçe konusunda herkesin fikrini almak istiyorum. | Büyükçe konusunda herkesin fikrini almak istiyorum. | I want to get everyone's opinion on the big deal. | 9349 | 1764 / 7579 |
| 5 | tr | Bir sonraki toplantıyı cuma günü yapalım. | Bir sonraki toplantıyı cuma günü yapalım. | Let's have the next meeting on Friday. | 9278 | 1512 / 7762 |
| 6 | en | Sure, I can take the first topic. | Sure, I can take the first topic. | Tabii ki, ilk konuyu ben alabilirim. | 14089 | 2802 / 11271 |
| 7 | en | The new design is ready for review. | The new design is ready for review. | Yeni tasarım gözden geçirilmeye hazır. | 26751 | 3018 / 23727 |
| 8 | en | Can we move the deadline to next Monday? | Can we move the deadline to next Monday? | Son tarihini gelecek Pazartesiye taşıyabilir miyiz? | 13540 | 3256 / 10279 |
| 9 | en | I will send the slides after the meeting. | I will send the slides after the meeting. | Toplantıdan sonra slaytları göndereceğim. | 8742 | 1889 / 6852 |
| 10 | en | Thank you everyone, that was a useful discussion. | Thank you everyone, that was a useful discussion. | Teşekkürler, yararlı bir tartışma oldu. | 10297 | 2329 / 7967 |

Recognition: 9 of 10 sentences were transcribed word for word (row 3 wrote the number "9'da" for "dokuzda"). Row 4 is a real Whisper error: "Bütçe" became "Büyükçe", and NLLB then translated the wrong word ("the big deal"). Translations are understandable; row 1 turned "start the meeting" into "get this meeting started", which is fine.

## Latency

| Measure | Value |
| --- | --- |
| Warm-up (first utterance, models loading, Turkish to English) | 28860 ms total (stt 5462, translate 23397); the browser saw the translation 28895 ms after release |
| Warm-up repeated in the full run (models already loaded) | 14041 ms total (stt 4055, translate 9983) |
| Median total of the ten rows | 10134 ms (sorted: 8742, 9278, 9349, 9724, 9970, 10297, 13540, 14089, 20710, 26751) |
| Median stt / median translate | 2109 ms / 8114 ms |
| Target in `docs/DESIGN.md` section 9 | about 3000 ms |

The target is missed by about 3x. The machine was heavily loaded by other work during the run (load average 14 to 19, read with `uptime` right after the run), so these numbers are a pessimistic upper bound, not a clean benchmark. Translation, not Whisper, is the slow part in every row (about 80 percent of the total), and it varied from 6.9 s to 23.7 s for sentences of similar length, which fits CPU contention. A clean measurement on an idle machine belongs to T-28.

## Failure cases (Step 5)

| Case | How it was made | What the UI shows | Verdict |
| --- | --- | --- | --- |
| Silent press | 2.5 s press with a silence WAV as the microphone | The server returned `error` code `no_speech`; the banner shows the raw server text "No speech detected." with a Dismiss button. Nothing was added to the subtitles. | Works, but the friendly message "Didn't catch that, try again." (DESIGN section 11) is missing because T-20 is not done (`ErrorBanner.tsx` still says "Minimal version: T-20 replaces this"). Covered by T-20; no new open item needed. |
| Denied microphone | The replaced `getUserMedia` rejected once with `DOMException` `NotAllowedError` | Under the button: "Microphone blocked. Allow it in the browser address bar and press the button again." No utterance was sent. | Matches DESIGN section 11. Caveat: this exercises the app's `catch` path, not Chrome's real permission UI. |

## Human-voice run

To be filled by a teammate with a real microphone (two tabs or two browsers, headphones on, room `demo`). Same columns as above; add the browser and microphone used.

| # | Lang | Said | Whisper heard | Other window saw | Total ms | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | tr | | | | | |
| 2 | tr | | | | | |
| 3 | tr | | | | | |
| 4 | tr | | | | | |
| 5 | tr | | | | | |
| 6 | en | | | | | |
| 7 | en | | | | | |
| 8 | en | | | | | |
| 9 | en | | | | | |
| 10 | en | | | | | |

## Problems found

1. **Latency far above the 3 s target** (median 10.1 s, warm-up 28.9 s). Cause is probably CPU contention plus NLLB on CPU (translate is 80 percent of the time), but this was not confirmed on an idle machine. Not fixed; for T-28 and T-30 measure again on a quiet machine, and consider `NLLB_DEVICE=mps` (TECH-NOTES lists MPS as unverified) or `MAX_UTTERANCE_SECONDS` limits. The first utterance after start takes about 29 s; start the demo with a warm-up sentence.
2. **No friendly "Didn't catch that" message** for `no_speech`: the raw server text is shown. This is the T-20 work.
3. **Whisper error on a Turkish word** ("Bütçe" to "Büyükçe") even with clean TTS audio. A model-quality item for the T-26 WER evaluation, not a code bug.
4. **Test limits:** the microphone path was replaced as described above, so Chrome's real device selection, real permission prompt and real room noise were not exercised. Also not exercised: a Safari MP4 recording, a third language, `end_meeting`, summary and transcript download (not part of T-15).

No code bug was found, so no source file was changed.

## Third language: German (T-22)

| Item | Value |
| --- | --- |
| Date | 2026-12-11 |
| Machine | Intel Core i7-11800H, 16 GB RAM, Windows 11 Pro, CPU only |
| Models | faster-whisper 1.2.1 `small` (`cpu`, `int8`); `facebook/nllb-200-distilled-600M` on `cpu` (transformers 5.27.0, torch 2.15.0) |
| Config | `MOCK_MODELS=0`, `SUPPORTED_LANGUAGES=tr,en,de`, backend on port 8100 |
| Room | `t22-check`; Ayse (`tr`), Bob (`en`), Dieter (`de`) |

How it was run: no browser and no microphone. A small Python WebSocket client opened three connections (one per language) and sent each sentence as one `utterance` with `mime_type` `audio/wav`. The audio is Windows text-to-speech (SAPI, voice "Tolga" for Turkish, "Zira" for English), 16 kHz mono WAV. Everything after the WebSocket is the real backend: `process_utterance`, faster-whisper, NLLB, fan-out to both listeners. A warm-up sentence (row 1 again) went first; it took 560 s in total because it also downloaded both models, and is not in the table.

| # | Lang | Said | Whisper heard | Other listener saw | German listener saw | Total ms | stt / translate ms |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | tr | Merhaba, toplantıyı başlatalım. | Merhaba, toplantıyı başlatalım. | (en) Hey, let's get this meeting started. | Hallo, wir starten das Treffen. | 4261 | 2409 / 1850 |
| 2 | tr | Bu hafta raporu bitirmemiz gerekiyor. | Bu hafta raporu bitirmemiz gerekiyor. | (en) We need to finish the report this week. | Wir müssen diesen Bericht in der Woche fertig machen. | 3952 | 2114 / 1838 |
| 3 | tr | Bir sonraki toplantıyı cuma günü yapalım. | Bir sonraki toplantıyı cuma günü yapalım. | (en) Let's have the next meeting on Friday. | Lasst uns das nächste Treffen am Freitag haben. | 4474 | 2148 / 2325 |
| 4 | en | Sure, I can take the first topic. | Sure, I can take the first topic. | (tr) Tabii ki, ilk konuyu ben alabilirim. | Natürlich kann ich das erste Thema nehmen. | 4057 | 2047 / 2008 |
| 5 | en | I will send the slides after the meeting. | I will send the slides after the meeting. | (tr) Toplantıdan sonra slaytları göndereceğim. | Ich schicke die Diagramme nach dem Treffen. | 4397 | 2060 / 2336 |
| 6 | en | Can we move the deadline to next Monday? | Can we move the deadline to next Monday? | (tr) Son tarihini gelecek Pazartesiye taşıyabilir miyiz? | Können wir die Frist auf den nächsten Montag verschieben? | 4489 | 1917 / 2571 |

Result: every utterance reached both listeners, each in their own language, and the German listener got a German translation every time. Translation time covers both target languages (one NLLB call per distinct language, Review focus item 4). Median total 4.3 s; this machine was idle, so it is closer to the 3 s target than the T-15 run. One translation slip: "slides" became "Diagramme" (charts) in row 5; the meaning is still clear.

Not tested: German as the **spoken** language (no German voice on this machine and no German speaker on hand), and the browser path (join form, `MediaRecorder`). Both are still open for T-30.
