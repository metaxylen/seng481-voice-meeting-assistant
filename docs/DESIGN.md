# Design: Voice Translation Meeting Assistant

SENG 481 Introduction to Generative AI, Team 25. Assigned topic: "P01 | Voice translation assistant, this will be a meeting assistant".

This document is the single source of truth for scope, architecture, message formats and configuration names. `docs/PLAN.md` breaks it into tasks. If a task and this document disagree, fix this document first, then the task.

External facts (install commands, model sizes, limits) live in `docs/TECH-NOTES.md`, each with a source URL.

## 1. Goal

A browser "meeting room" that shows live subtitles in each participant's own language.

1. Each participant joins a room with a display name and a language (Turkish `tr` and English `en` required; a third language is a bonus).
2. A participant taps the microphone once and speaks. The browser cuts their speech into sentences when they pause, and each sentence goes to the server as one recording.
3. The server turns the audio into text (Gemini for finished sentences with Whisper as the fallback, Whisper alone for the live partial captions), then translates the text into the language of every other participant with Meta NLLB-200.
4. Everyone sees the subtitle in their own language with the speaker's name.
5. At the end, the room offers a downloadable transcript and a short summary with action items.

The visible goal is a demo that works in front of the class. It does not need to be perfect.

## 2. Users and demo scenario

Users: people in the same physical room, or on a Zoom/Discord call, who do not share a language.

Demo scenario (3 minutes, one laptop with 2 or 3 browser windows: a normal window, a private window and a second browser, each joined as a different participant, headphones on; plus a recorded backup video. Several devices are the optional task T-33):

1. Serenay opens the app, creates room `demo` (use a new name such as `demo-2` for every rehearsal: a room whose meeting ended takes no new joins), name "Serenay", language Turkish.
2. Doruk joins `demo` as "Doruk", language English.
3. Serenay taps the microphone and says "Merhaba, toplantıyı başlatalım." Doruk's screen shows `Serenay: Hello, let's start the meeting.` Serenay's screen shows her own Turkish line.
4. Doruk answers in English. Serenay sees it in Turkish.
4a. Optional camera beat (T-49, T-50, T-51): before step 3 both speakers press the camera button (or `V`). Their faces appear as tiles in each room, and the projector page shows the face of whoever is speaking above the giant captions. The camera is a bonus layer: if it fails, the speakers turn it off and the translation demo goes on unchanged (`docs/DEMO.md`).
5. Someone presses "End meeting". Both screens show the transcript download and the summary with action items.
6. Optional last step: Doruk turns on "Read aloud" and hears the Turkish speech translated and spoken (ElevenLabs, one fixed voice).

## 3. Goals and non-goals

Goals:

- Spoken sentence to subtitles in at most about 3 seconds for a short utterance on a laptop CPU (a target to measure, see section 9).
- Rooms with 2 to `MAX_PARTICIPANTS` people, each with their own language.
- Transcript download and an LLM (or extractive) summary.
- A small evaluation: WER for two Whisper sizes, BLEU for NLLB, end-to-end latency.

Non-goals (each one is a decision, not an omission):

- No media server (no LiveKit). Camera video and live voice between speakers are peer-to-peer WebRTC (T-49 and live voice, below). The stage and the audience phones never play live voices.
- No voice cloning. The optional text-to-speech uses one pre-made ElevenLabs voice.
- No database. Room state lives in memory and disappears when the backend restarts.
- No accounts, no login, no authentication. A room is joined by knowing its name.
- No live "while you speak" streaming recognition. One spoken sentence (cut at a pause by the browser) equals one utterance.
- No cloud deployment. The demo runs on one laptop (`localhost`); other devices need HTTPS (optional task T-33).

## 4. Architecture

```mermaid
flowchart LR
    subgraph Browser["Browser (Next.js, one per participant)"]
        MIC["Microphone"] --> REC["MediaRecorder<br/>(one recording per sentence, cut by a voice-activity detector)"]
        REC -->|"utterance (JSON, base64 audio)"| WSC["WebSocket client"]
        WSC -->|"translation / transcript / summary / tts_audio"| UI["Subtitles + controls"]
    end

    subgraph Server["Backend (FastAPI, one process)"]
        WSS["WebSocket endpoint /ws"] --> RM["RoomManager<br/>(in-memory rooms)"]
        WSS --> PIPE["process_utterance()"]
        PIPE --> STT["Transcriber<br/>faster-whisper"]
        PIPE --> TR["Translator<br/>NLLB-200 600M"]
        RM --> STORE["Transcript entries<br/>(in memory)"]
        WSS --> SUM["summarize_meeting()<br/>Gemini or extractive"]
        PIPE -. optional .-> TTS["Synthesizer<br/>ElevenLabs"]
        HTTP["GET /health<br/>GET /rooms/{id}/transcript"] --> STORE
    end

    WSC <--> WSS
    SUM -. free tier .-> GEM["Gemini API"]
    TTS -. free tier .-> EL["ElevenLabs API"]
```

One backend process, one WebSocket per participant, no queue, no database. Model calls run in worker threads (`asyncio.to_thread`) behind a semaphore of size `MODEL_CONCURRENCY` (default 1), so the event loop stays responsive and the CPU is not overloaded. Keep `MODEL_CONCURRENCY` at 1: `NllbTranslator` and `FasterWhisperTranscriber` are not thread-safe (the NLLB tokenizer's `src_lang` is shared, and both load lazily without a lock), and the semaphore is what makes that safe.

Repo layout (created by the tasks in `docs/PLAN.md`):

```text
backend/
  app/
    main.py            # create_app(), /health, /ws, /rooms/{id}/transcript
    services.py        # Services, build_services()
    config.py          # Settings, get_settings()
    languages.py       # LANGUAGES table
    protocol.py        # message models (pydantic)
    rooms.py           # Participant, TranscriptEntry, Room, RoomManager
    stt.py             # Transcriber, MockTranscriber, FasterWhisperTranscriber, get_transcriber()
    translate.py       # Translator, MockTranslator, NllbTranslator, get_translator()
    pipeline.py        # process_utterance()
    transcript_export.py  # render_transcript_txt()
    summary.py         # SummaryResult, extractive_summary(), summarize_meeting()
    tts.py             # Synthesizer, MockSynthesizer, ElevenLabsSynthesizer, get_synthesizer()
  tests/
  eval/                # WER, BLEU, latency scripts and test data
  requirements.txt  requirements-dev.txt  requirements-models.txt  requirements-eval.txt
frontend/
  app/page.tsx                 # join screen
  app/room/[roomId]/page.tsx   # thin wrapper around RoomClient
  components/                  # JoinForm, CaptionSample, RoomClient, RoomScreen (room and end-of-meeting screens), SubtitleList, MicControl, ParticipantList, MeetingEndedPanel, ErrorBanner
  lib/                         # protocol.ts, roomState.ts, languages.ts, audio.ts, config.ts, session.ts, useRoomSocket.ts, useRecorder.ts, demo.ts, useDemoRoom.ts
docs/  .github/  .env.example  AGENTS.md  CLAUDE.md  README.md
```

## 5. Data flow of one utterance

Example: Serenay (Turkish) and Doruk (English) are in room `demo`.

1. Serenay taps the microphone once. `useHandsFreeMic` calls `getUserMedia({audio: true})` once (needs `https` or `localhost`; the permission prompt appears only here) and keeps the stream open. An `AnalyserNode` on that stream is read every 50 ms and the pure `segmenter` (`lib/segmenter.ts`) decides when a sentence starts and ends (section 8). `MediaRecorder` takes the first MIME type from `pickMimeType()` that `MediaRecorder.isTypeSupported()` accepts.
2. She speaks, then pauses for about 0.8 seconds (or the sentence reaches 28 seconds). The recorder for that sentence stops, the chunks become one `Blob`, and the blob becomes base64. A new recorder is already waiting for the next sentence. Tapping the microphone again (or Space) stops listening.
3. The browser sends an `utterance` message (section 6) over the existing WebSocket.
4. The backend checks the sender joined, the audio is not empty and not larger than `MAX_AUDIO_BYTES`, then calls `process_utterance(...)`.
5. `process_utterance` runs `transcriber.transcribe(audio, mime_type, language)` in a worker thread. Result: text in Serenay's language. If the text is empty, it sends an `error` with code `no_speech` to Serenay only and stops.
6. It sends `transcript` to Serenay (what Whisper heard, so she can see mistakes).
7. For each distinct target language among the other participants, it runs `translator.translate(text, "tr", target)` once, however many people speak that language. Participants whose language equals the speaker's language receive the original text with `translated: false`.
8. It sends one `translation` message to every participant except the speaker (Doruk sees the English subtitle with "Serenay" as the speaker). Each message carries `timings_ms`.
9. It appends a `TranscriptEntry` (speaker, source text, all translations, timestamp) to the room.
10. If a participant joined with `tts: true`, the backend synthesizes their translation with `Synthesizer.synthesize` and sends `tts_audio` to them (Phase 3 only).

## 6. WebSocket message protocol

Endpoint: `ws://localhost:8000/ws`. All messages are JSON objects with a string `type`. The first message from a client must be `join`. Unknown or malformed messages get an `error` with code `bad_message` and the connection stays open.

Language codes are lower-case two-letter codes from `languages.py`: `tr`, `en`, plus optional `de`, `fr`, `es`.

### Client to server

| `type` | Fields | Notes |
| --- | --- | --- |
| `join` | `room_id: str`, `name: str`, `language: str`, `tts: bool` (default `false`), `viewer: bool` (default `false`), `stage: bool` (default `false`) | `room_id` 1-40 chars of `[a-zA-Z0-9_-]`; `name` 1-30 chars; the room is created if absent. Joining a room whose meeting already ended gives `meeting_ended`: use a new room name for a new meeting. `viewer` and `stage` are described under "Viewers" below. |
| `utterance` | `utterance_id: str`, `mime_type: str`, `audio_b64: str`, `duration_ms: int` | `utterance_id` is a client-generated UUID. `audio_b64` is one complete recording of one spoken sentence. |
| `partial_audio` | `utterance_id: str` (1-64 chars, the id the final `utterance` will use), `mime_type: str`, `audio_b64: str`, `duration_ms: int` | Live partial captions: the audio of the sentence recorded so far, sent about once a second while the person speaks. Best effort and never stored: dropped without an error when this speaker already has a partial running, when the last one was under 0.5 s ago, when the model is busy with a final, when the audio is over 15 s, bad or too large, or when the `utterance` with the same id already arrived. Viewers cannot send it (`bad_message`). Answered by `caption_partial`; never translated, spoken, stored or counted. |
| `test_utterance` | `utterance_id: str`, `mime_type: str`, `audio_b64: str`, `duration_ms: int`, `language: str`, `target_languages: str[]` (default `[]`, at most 4) | The pre-join check (section 12, "Ready screen"). Allowed before `join` only, never counts as a bad attempt. Limited per socket so one person cannot fill the shared model queue for a whole room: one test at a time (`test_busy`), five tests in total (`test_limit`, failed tests count, refusals do not), none once the socket has joined (`test_after_join`). Runs the same limits, Whisper and NLLB as `utterance`, but `language` says what the person speaks and `target_languages` what to translate into (the speaker's own language is skipped). Answered only to the sender with `test_result`; no room is created or touched and nothing is stored, so a test never reaches a transcript, a highlight or a summary. Errors are the `utterance` ones (`audio_empty`, `audio_too_large`, `no_speech`, `stt_failed`, `translation_failed`) plus `unsupported_language`, `test_busy`, `test_limit` and `test_after_join`, each with the `utterance_id`. |
| `end_meeting` | none | Any participant can end the meeting; the server replies with `summary` to everyone. |
| `leave` | none | Clean exit; the server also treats a socket close as `leave`. |
| `react` | `emoji: str` | One of `👏 😂 😮 ❤️ 🔥` (anything else is `bad_message`). Any joined client may send it; the server drops more than 5 per second per sender without an error. Batched to the stage, see `reaction`. |
| `speaking` | `active: bool` | Your microphone heard speech start (`true`) or stop (`false`). Only changes are relayed; a new `true` within 0.3 s of the last one is dropped (T-42). |
| `ask` | `question_id: str` (1-64 chars), `question: str` (1-300 chars, not blank) | Ask the meeting (T-41): answered with `answer` from what was said so far. One question at a time and at most 6 a minute per connection; a refused question still gets an `answer` that says to wait. Viewers cannot ask (`bad_message`). |
| `camera` | `on: bool` (strict boolean: `"true"` and `1` are `bad_message`) | Speakers only. Sets "my camera is on/off". `on: true` when already on, or `on: false` when already off, changes nothing and relays nothing. `on: true` while `MAX_CAMERAS` cameras are already on: the sender gets `error` `camera_limit` and nothing is relayed or stored. Otherwise the change is stored on the participant and relayed as `camera` (T-49). |
| `mic` | `on: bool` (strict boolean) | Speakers only. Sets "my microphone is on (hands-free listening) / off" so every tile and avatar can show a mic badge. Only changes are relayed; the state is stored on the participant for late joiners. At most 8 changes per 5 s per connection are relayed (the stored state still follows); viewers get `bad_message`. Never audio. Clients that never send it stay "unknown": no badge. |
| `chat` | `text: str` (1-500 chars after trimming; line breaks allowed, other control characters and bidi overrides are `bad_message`) | A text chat message in the sender's language (T-60). The server translates it once per language the room's people read (same translator and model lock as captions) and sends each person their own `chat` copy, the sender included. At most `CHAT_PER_MINUTE` per connection (default 20); more get `error` `chat_limit` and are dropped. Viewers get `bad_message`. |
| `tts` | `on: bool` (strict boolean) | Switches read-aloud on or off after joining (the room header button), same meaning as `join.tts`. Not relayed; ignored for viewers. No reply. |
| `rtc_offer`, `rtc_answer` | `to: str` (1 to 40 chars), `sdp: str` (1 to 16384 chars), optional `channel: "video" \| "voice"` (default `video`) | Speakers and the stage. Relayed to exactly one participant (T-49). `channel: "voice"` is the live-voice connection between speakers; `rtc_ice` takes the same field. |
| `rtc_ice` | `to: str` (1 to 40 chars), `candidate: object` (the `RTCIceCandidateInit` the browser produced; its JSON must be at most 4096 bytes) | Speakers and the stage. Relayed to exactly one participant. End-of-candidates is not sent (T-49). |

### Server to client

| `type` | Fields | Sent to |
| --- | --- | --- |
| `joined` | `participant_id: str`, `room_id: str`, `participants: Participant[]`, `assistant: bool` (the live AI assistant runs in this room, T-41; always `false` for viewers), `started_at: float` (Unix seconds when the room was created; the meeting clock counts from it, T-48) | the joining client |
| `participants` | `participants: Participant[]` | everyone in the room, after each join or leave |
| `transcript` | `utterance_id`, `speaker_id`, `speaker_name`, `language`, `text`, `ts` | the speaker only |
| `translation` | `utterance_id`, `speaker_id`, `speaker_name`, `source_language`, `target_language`, `source_text`, `text`, `translated: bool`, `ts`, `timings_ms: {stt: int, translate: int, total: int}` | every participant except the speaker |
| `caption_partial` | `participant_id`, `name`, `language` (spoken), `utterance_id`, `text` (what Whisper heard of the sentence so far) | every speaker (the sender too) and the stage, not audience phones. The UI shows it dimmed under the speaker's name and replaces it when the final `transcript` (own) or `translation` with the same `utterance_id` arrives; a partial nothing replaces is dropped after 3 s. Transcripts, summaries, analytics and dubbing use finals only. |
| `test_result` | `utterance_id`, `language` (spoken), `text` (what Whisper heard), `translations: {lang: text}` (one entry per requested target), `timings_ms: {stt, translate, total}` | the sender of the `test_utterance` only |
| `tts_audio` | `utterance_id`, `mime_type` (`audio/mpeg`), `audio_b64`, `speaker_id`, `voice` (index of the dubbing voice, T-45) | speakers who joined with `tts: true` (Phase 3); never viewers, even if their `join` says `tts: true` |
| `summary` | `language`, `text`, `action_items: str[]`, `backend` (`gemini` or `extractive`), `fallback_reason` (`ai_off`, `ai_failed` or null: why the summary is extractive) | each participant, in their own language, after `end_meeting` |
| `speaking` | `participant_id`, `name`, `active` | the other speakers and the stage, but not audience phones, when someone's speech starts or stops, and `active: false` when a speaker leaves mid-sentence (T-42). The UI shows "Name is speaking" until that person's next `translation` arrives. |
| `mic` | `participant_id`, `on` | the other speakers and the stage (never the sender, never audience phones); a newcomer also gets every state already known right after the cameras. |
| `chat` | `id`, `participant_id`, `name`, `source_language`, `original`, `text`, `target_language`, `translated`, `ts` | every person in the room, the sender too, each in their own language (`text == original` and `translated: false` for the source language or when the translation failed); a newcomer gets the history (at most `MAX_CHAT_HISTORY`, default 200) in their language right after joining. Never audience phones or the stage (T-60). |
| `live_summary` | `language`, `text`, `decisions: str[]`, `action_items: {owner: str or null, task: str, due: str or null}[]`, `ts` | each speaker in their own language, when new speech arrived, at most once per room every 30 s (one Gemini call makes every language). A late joiner gets the latest notes right after `joined`. Not sent to viewers or the stage (T-41) |
| `answer` | `question_id`, `language`, `text` | the client that sent the `ask` only, in its language (T-41) |
| `meeting_ended` | none | everyone, right after `end_meeting` is accepted and before `summary` |
| `audience` | `total: int`, `by_language: {code: int}` | everyone in the room, when viewers join or leave (at most every 500 ms); a new viewer also gets it right after `joined` |
| `reaction` | `counts: {emoji: int}` | stage viewers only: every reaction received in the last 250 ms, per emoji (one message per room per 250 ms, none when nobody reacted) |
| `camera` | `participant_id: str`, `on: bool` | Every speaker except the sender, and the stage. Never an audience phone. A speaker or the stage that joins later gets one `camera` per camera that is already on, oldest first, right after `participants` (T-49). |
| `rtc_offer`, `rtc_answer` | `from: str` (the sender's participant id), `sdp: str`, `channel: "voice"` only for live voice (video relays are unchanged) | Only the participant named in `to` (T-49). |
| `rtc_ice` | `from: str`, `candidate: object` | Only the participant named in `to` (T-49). |
| `rtc_close` | `participant_id: str` | Every speaker and the stage still in the room, when a speaker or the stage leaves or disconnects. Tells them to close the connection with that id (the stage is not in `participants`, so this is the only way speakers learn it went away) (T-49). |
| `error` | `code: str`, `message: str`, `utterance_id: str or null` | the client that caused it |

`Participant` = `{participant_id: str, name: str, language: str}`. `ts` is a Unix timestamp in seconds (float).

### Viewers (T-39, T-40, T-44)

A **viewer** reads captions and nothing else: `join` with `viewer: true`. It has no microphone (`utterance` and `end_meeting` from a viewer are `bad_message`, and so is `speaking`), is not a speaker, and is not listed in `participants` (so the speakers' screens do not change when 80 phones come and go). It is not limited by `MAX_PARTICIPANTS` but by `MAX_VIEWERS` (the stage is exempt), and viewer names may repeat (`Guest`). It receives a `translation` for every utterance in its own `language`, like a participant; when the speaker uses the same language the message has `translated: false` and the original text. It also gets `summary` in its language after `end_meeting`. Viewers are counted per language in `audience`.

The **stage** (the projector page) is a viewer with `stage: true`. It is not counted in `audience`, and it gets one `translation` per language the people in the room use (speakers and viewers), all with the same `utterance_id`, so it can show two languages side by side and switch the pair. With only one language in the room it gets one `translation` with `translated: false`. Every `translation` carries `source_text`, so the stage always has the original.

Camera video (T-49): viewers never send or receive camera messages; the stage is an exception for rtc only. An audience phone that sends `camera` or any `rtc_*` gets `bad_message`, and nothing camera-related is ever sent to it. The stage receives `camera` and `rtc_close`, may send and receive `rtc_offer`, `rtc_answer` and `rtc_ice`, and gets `bad_message` for `camera`: it only receives video, over one receive-only connection per camera that is on. More than `RTC_PER_SECOND = 60` `rtc_*` messages in one second from one connection are dropped silently (live-voice signaling has its own budget of the same size), `rtc_*` to an unknown id, to yourself or to an audience phone is dropped silently, and after `end_meeting` nothing camera-related is relayed (and no error is sent).

Translation still runs once per language, however many viewers read it: the pipeline makes one translation per distinct target language and sends the same text to every viewer of that language, concurrently (`backend/app/pipeline.py`). The `audience` message is throttled per room (`backend/app/audience.py`): the first change goes out at once, further changes inside 500 ms collapse into one trailing message that carries the final numbers. `reaction` batches work the same way every 250 ms.

Example `translation` message:

```json
{
  "type": "translation",
  "utterance_id": "6f1c0a52-8d3e-4a8b-9c0e-2b7d4f1e9a11",
  "speaker_id": "p_1",
  "speaker_name": "Serenay",
  "source_language": "tr",
  "target_language": "en",
  "source_text": "Merhaba, toplantıyı başlatalım.",
  "text": "Hello, let's start the meeting.",
  "translated": true,
  "ts": 1765000000.5,
  "timings_ms": {"stt": 1100, "translate": 450, "total": 1700}
}
```

`error` codes (the `message` is English, the UI maps `code` to a friendly sentence):

| `code` | Meaning |
| --- | --- |
| `bad_message` | Not JSON, unknown `type`, or missing fields |
| `not_joined` | A message other than `join` arrived first |
| `invalid_room_id` | `room_id` fails the pattern |
| `invalid_name` | Empty or too long name |
| `name_taken` | Another participant in the room already uses that name |
| `unsupported_language` | Language not in `SUPPORTED_LANGUAGES` |
| `room_full` | `MAX_PARTICIPANTS` reached |
| `room_full_viewers` | `MAX_VIEWERS` audience viewers are already in the room (the stage and speakers are not affected) |
| `audio_too_large` | Decoded audio larger than `MAX_AUDIO_BYTES` |
| `audio_empty` | Empty or undecodable audio |
| `no_speech` | Whisper returned no text |
| `stt_failed` | The model raised an exception while transcribing (audio that cannot be decoded is `audio_empty`) |
| `translation_failed` | Translator raised an exception |
| `meeting_ended` | An `utterance` or a `join` arrived after the meeting ended |
| `summary_failed` | Gemini and the extractive fallback both raised an exception |
| `test_busy` | A `test_utterance` arrived while the previous one on this socket was still running |
| `test_limit` | More than 5 `test_utterance` on one socket; reload the page to test again |
| `test_after_join` | A `test_utterance` arrived on a socket that already joined a room |
| `camera_limit` | A `camera` `on: true` arrived while `MAX_CAMERAS` cameras were already on in the room (T-49); the camera button shows it, no error banner |
| `chat_limit` | More than `CHAT_PER_MINUTE` chat messages in 60 s on one connection (T-60); the message is dropped and the chat panel shows a calm note, no error banner |

## 7. HTTP endpoints

| Method and path | Result |
| --- | --- |
| `GET /health` | `{"status": "ok"}` |
| `GET /rooms/{room_id}/transcript?lang=tr&format=txt` | The transcript in that language. `format` is `txt` (default, `text/plain; charset=utf-8`), `srt` (`application/x-subrip; charset=utf-8`) or `vtt` (`text/vtt; charset=utf-8`, T-47); header `Content-Disposition: attachment; filename="transcript-<room_id>-<lang>.<format>"`. `404` if the room is unknown, `400` for a missing or unsupported `lang` or `format`. The `txt` file also has the chat messages (T-60) in time order as `[HH:MM:SS] Name (chat): text`; `srt` and `vtt` never do (chat has no timing). |
| `GET /rooms/{room_id}/peek` | `{"room_id", "exists": bool, "ended": bool, "participants": [{"name", "language"}]}`. Who is in the room, for the ready screen; no ids, nothing is created (an unknown room is `exists: false` with no participants, status 200). `400` if the room id fails the pattern of section 6. |

Transcript line format: `[HH:MM:SS] Speaker: text` (time is local time of the backend), one line per utterance, in `lang`; if an utterance has no translation into `lang`, the source text is used.

Subtitle files (T-47): one cue per utterance, text `Speaker: text` on one line (same language rule). Times count from the room's creation, so they line up with a recording started with the meeting: a cue starts when its utterance was stored, lasts its reading time (`len(text) / 15` s, clamped to 1.5 to 7 s), ends no later than the next cue starts, and lasts at least 0.5 s. SRT numbers its cues and writes `HH:MM:SS,mmm`; WebVTT starts with `WEBVTT` and writes `HH:MM:SS.mmm`.

## 8. Audio format decisions

- The browser records with `MediaRecorder`. `pickMimeType()` tries, in order, `audio/webm;codecs=opus`, `audio/webm`, `audio/mp4`, `audio/ogg;codecs=opus` and uses the first one for which `MediaRecorder.isTypeSupported()` is true. Chrome and Firefox normally give WebM/Opus, Safari normally gives MP4 (verify on the demo machines; see TECH-NOTES).
- One spoken sentence is one complete recording: `recorder.start()` without a timeslice, `stop()` when the segmenter ends the sentence. The server limit is 30 s (`MAX_UTTERANCE_SECONDS`; `MAX_RECORD_SECONDS = 30` in the frontend); a sentence is cut at 28 s, and the pre-roll (below) is at most 1 s, so a recording stays under it.
- Hands-free cutting (`lib/segmenter.ts`, pure and tested; `lib/useHandsFreeMic.ts` feeds it). The microphone stays open between sentences, so there is no permission prompt per sentence.
  - Level: RMS of the `AnalyserNode` time-domain samples, every 50 ms.
  - Calibration: the first 300 ms measure the room noise; the speech threshold is 2.5 times the mean noise level, never below 0.015 and never above 0.08.
  - A sentence starts when the level reaches the threshold and ends after 800 ms below it. Speech shorter than 400 ms (a cough, a click) is dropped. A sentence never runs longer than 28 s; then a new one starts at once.
  - Pre-roll: while nobody speaks, a new `MediaRecorder` starts every 500 ms and only the newest two are kept. When speech starts the older one is used, so the recording begins 0.5 to 1 s before the first syllable.
  - Fallback: a browser without `AudioContext` gets a manual mode: one tap starts one recording, the next tap sends it.
- The audio travels as base64 inside the JSON `utterance` message. Reason: one message type per step, no binary framing to get wrong; the cost is about 33 percent more bytes, irrelevant for 30 s of Opus on `localhost`.
- The backend decodes whatever the browser sends with faster-whisper, which decodes through the PyAV library (it bundles FFmpeg, so no system `ffmpeg` is needed). faster-whisper resamples to 16 kHz mono internally. If a browser format fails to decode, task T-05 has a step to record a real sample and prove it.
- `MAX_AUDIO_BYTES` default 2,000,000 (about 2 MB) protects the server from huge messages.

## 9. Latency target

Target: for an utterance of 3 to 5 seconds of speech, the time from the server receiving `utterance` to the last `translation` sent is at most about 3 seconds on a laptop CPU with Whisper `small` and NLLB-600M, with `MODEL_CONCURRENCY=1`. The fields `timings_ms.stt`, `timings_ms.translate` and `timings_ms.total` exist so task T-28 can measure it. If the target is missed, the fallback order is: use Whisper `base`, then use `MAX_UTTERANCE_SECONDS=15`. The numbers are in `docs/EVALUATION.md`.

Speed set-up (T-32): NLLB runs through CTranslate2 (int8 on CPU, beam size 2, 4 threads) instead of plain transformers, Whisper decodes greedily (`WHISPER_BEAM_SIZE=1`) and, on Apple Silicon only, in float32 (faster than int8 there), and both models are loaded and run once at startup (`WARM_UP_MODELS=1`), so the first utterance is as fast as the rest. On the author's MacBook Pro M4 Pro the median for a 2 to 3 s sentence went from 2061 ms to 740 ms (details in `docs/EVALUATION.md`, "Latency after T-32"). The old transformers translator stays available with `NLLB_ENGINE=transformers`.

## 10. Configuration (environment variables)

Backend variables are read in `backend/app/config.py` (`Settings`) from the process environment and from a local `.env` file. The file `.env.example` lists the names. Never commit `.env`.

| Variable | Default | Meaning |
| --- | --- | --- |
| `BACKEND_HOST` | `127.0.0.1` | uvicorn bind address |
| `BACKEND_PORT` | `8000` | uvicorn port |
| `ALLOWED_ORIGINS` | `http://localhost:3000` | CORS origins, comma separated |
| `SUPPORTED_LANGUAGES` | `tr,en,de,es,fr` | Enabled language codes. Must contain every language the join form offers (`frontend/lib/languages.ts`); a test fails when the two drift |
| `MAX_PARTICIPANTS` | `6` | Per room |
| `MAX_VIEWERS` | `300` | Audience viewers per room (the stage is not counted); the next phone gets `room_full_viewers` |
| `MAX_CAMERAS` | `4` | Cameras on at once per room (minimum 1, T-49); the next `camera` `on: true` gets `camera_limit` |
| `CHAT_PER_MINUTE` | `20` | Chat messages per minute per connection (T-60); more get `chat_limit` |
| `MAX_CHAT_HISTORY` | `200` | Chat messages a room keeps for late joiners, the transcript download and the summary (T-60); older ones are dropped |
| `MAX_AUDIO_BYTES` | `2000000` | Largest accepted decoded audio |
| `MAX_UTTERANCE_SECONDS` | `30` | Longest accepted `duration_ms` |
| `ROOM_TTL_MINUTES` | `120` | Idle rooms are dropped after this |
| `DEMO_ROOM_ENABLED` | `1` | `1` replays the saved demo meeting in the room named by `DEMO_ROOM_ID` while someone is in it; `0` switches the demo room off |
| `DEMO_ROOM_ID` | `canli-demo` | Room id of the saved demo meeting |
| `MODEL_CONCURRENCY` | `1` | Parallel model calls. Keep at 1: the model classes are not thread-safe (section 4) |
| `MOCK_MODELS` | `0` | `1` forces mock STT, translation, summary and TTS (no downloads, no keys) |
| `WHISPER_BACKEND` | `faster-whisper` | `faster-whisper` or `mock` |
| `WHISPER_MODEL` | `small` | Whisper size: `tiny`, `base`, `small`, `medium` |
| `WHISPER_DEVICE` | `cpu` | `cpu` or `cuda` |
| `WHISPER_COMPUTE_TYPE` | `float32` on Apple Silicon, `int8` elsewhere | CTranslate2 compute type |
| `WHISPER_BEAM_SIZE` | `1` | Whisper beam size; 1 is greedy decoding (fastest), 5 was the old value |
| `WHISPER_CPU_THREADS` | `0` | CPU threads for Whisper; 0 = faster-whisper default |
| `TRANSLATOR_BACKEND` | `nllb` | `nllb` or `mock` |
| `NLLB_MODEL` | `facebook/nllb-200-distilled-600M` | Hugging Face model id |
| `NLLB_DEVICE` | `cpu` | `cpu`, `cuda` or `mps` |
| `NLLB_ENGINE` | `ctranslate2` | `ctranslate2` (fast; converts the model once, falls back to `transformers` if it cannot load) or `transformers` (plain Hugging Face, slower) |
| `NLLB_CT2_DIR` | `~/.cache/meeting-translate/nllb-200-distilled-600M-ct2-int8` | Where the converted CTranslate2 model is stored (about 600 MB, created on first start, never in git) |
| `NLLB_COMPUTE_TYPE` | `int8` | CTranslate2 quantization of the converted model |
| `NLLB_BEAM_SIZE` | `2` | Translation beam size (CTranslate2 engine) |
| `NLLB_THREADS` | `4` | CPU threads for one translation (CTranslate2 engine); 0 = CTranslate2 default |
| `WARM_UP_MODELS` | `1` | `1` loads both models and runs one tiny call at startup (ignored when `MOCK_MODELS=1`) |
| `SUMMARY_BACKEND` | `auto` | `auto` (Gemini if `GEMINI_API_KEY` set, else extractive), `gemini`, `extractive` |
| `ASSISTANT_BACKEND` | `auto` | Live assistant panel (T-41): `auto` (Gemini if `GEMINI_API_KEY` is set and `MOCK_MODELS=0`, else off: the panel says it needs a key), `gemini`, `mock` (simple local rules, for demos and tests), `off` |
| `GEMINI_API_KEY` | empty | Google AI Studio key, optional |
| `GEMINI_MODEL` | `gemini-4-hydrogen` | Model with a free tier (listed on the Gemini models and pricing pages, checked 2026-12-05) |
| `TTS_BACKEND` | `off` | `off`, `elevenlabs`, `mock` |
| `ELEVENLABS_API_KEY` | empty | ElevenLabs key, optional, local `.env` only |
| `ELEVENLABS_VOICE_ID` | `JBFqnCBsd6RMkjVDRZzb` | The one pre-made voice ("George" in the ElevenLabs quickstart) |
| `ELEVENLABS_DUB_VOICE_IDS` | George, Sarah, Brian, Charlotte (default voices) | Dubbing (T-45): one voice per speaker in join order, kept for the meeting; empty means everyone gets `ELEVENLABS_VOICE_ID` |
| `ELEVENLABS_MODEL_ID` | `eleven_flash_v2_5` | Low-latency model that covers Turkish, English and German |
| `HF_HOME` | Hugging Face default | Optional: where models are cached |

Frontend variables (in `frontend/.env.local`, names start with `NEXT_PUBLIC_` because the browser reads them):

| Variable | Default | Meaning |
| --- | --- | --- |
| `NEXT_PUBLIC_BACKEND_WS_URL` | `ws://localhost:8000/ws` | WebSocket endpoint |
| `NEXT_PUBLIC_BACKEND_HTTP_URL` | `http://localhost:8000` | Transcript download base URL |
| `NEXT_PUBLIC_TURN_URL` | empty | Optional TURN server for camera video across networks (T-49): one url or several separated by commas (`turn:` or `turns:`). Used only when all three TURN variables are set |
| `NEXT_PUBLIC_TURN_USERNAME` | empty | TURN user name |
| `NEXT_PUBLIC_TURN_CREDENTIAL` | empty | TURN password. Never commit a real value; it reaches the browser, so use a short-lived or demo-only credential |

## 11. Errors the user sees

| Situation | What the UI shows |
| --- | --- |
| Microphone permission denied | Banner: "Microphone blocked. Allow it in the browser address bar and press the button again." |
| Browser cannot record (no `MediaRecorder`) | Join screen warning: "This browser cannot record audio. Use Chrome, Edge, Firefox or Safari." |
| WebSocket cannot connect or drops | Banner "Connection lost. Reconnecting..." with a Reconnect button; on reconnect the client re-sends `join` |
| `no_speech` | Small toast "Didn't catch that, try again." |
| `test_busy`, `test_limit`, `test_after_join` (ready screen) | The check card shows the problem sentence under the failed step; the user can still join |
| `stt_failed`, `translation_failed` | Toast "Something went wrong with that sentence." The room keeps working. |
| `name_taken`, `room_full`, `unsupported_language`, `invalid_*`, `meeting_ended` (all on join) | Message under the join form field; the user stays on the join screen |
| Summary falls back to extractive | Summary panel shows a small label "Basic summary (no AI key)" |
| TTS fails or quota ends | Toast "Read aloud unavailable"; subtitles continue |

## 12. UI screens

Visual direction: dark background (near-black blue-grey), light text, one accent colour (violet or amber, not green), large readable subtitles, no plain white page. Mobile first (390 px width), then desktop.

Join screen (`/`):

```text
+------------------------------------------+
|  Meeting Translate                       |
|  Everyone reads the meeting in their     |
|  own language.                           |
|                                          |
|  Room    [ demo                    ]     |
|  Name    [ Serenay                 ]     |
|  Language [ Türkçe  v ]                  |
|  [ ] Read translations aloud             |
|                                          |
|  [        Join room        ]             |
|  (error text appears here)               |
+------------------------------------------+
```

Ready screen (`/ready/[roomId]`, between the join form and the room): the join form saves the choices and opens this screen. It asks for the microphone here (so the first press in the room is not a permission dialog), shows a live level meter and, with more than one microphone, a device picker. The person says a test sentence and three steps light up in order: "We hear you" (the level crossed the speech threshold), "We wrote it" (the real Whisper transcript appears), "We translated it" (the same sentence in another language: the first other language in the room from `GET /rooms/{id}/peek`, else `en` for a Turkish or German speaker and `tr` for an English one). The test is one `test_utterance` on its own WebSocket; it is answered to that socket only and never reaches the room. The side panel lists who is already here (names and languages). **Join now** is always enabled (a refused microphone or a failed test never blocks joining: the message says what happened and how to fix it); **Skip test** joins directly. Joining stops the test microphone; the room then starts the mic and the camera as chosen in the preview below (T-57). A direct `/room/<id>` link skips this screen and starts with both off until tapped.

Ready page: camera and mic preview (T-57): above the test card a Meet-style lobby (`components/LobbyPreview.tsx`, `lib/useLobbyPreview.ts`, styles in `app/lobby.css`). It opens the camera on arrival (its own `openCamera` stream) and shows you in a 16:9 box, mirrored by CSS only (what the room receives is not flipped), with your name in the corner and your avatar when the camera is off. Next to the round mic toggle five level bars follow your voice; they read a separate audio-only stream through an `AnalyserNode` (`lib/levelMeter.ts`: RMS, fast rise, slow fall, flat below the noise floor) and never record or send anything. Both toggles carry `aria-pressed` and a visible label ("Camera on", "Mic off"). The choice travels to the room in `sessionStorage` (`JoinInfo.camera` and `JoinInfo.mic`, missing values read as camera off and mic on); the room applies it once after joining through the dock's own start paths. Join stops every preview track first, so the camera light goes out before the room opens its own stream. A blocked or missing camera or microphone disables its toggle and shows one calm line (both at once share one line); **Join now** still works. At 390 px the box is the full width of the screen. Out of scope: picking between several cameras, background blur, a speaker test sound.

Room screen (`/room/[roomId]`):

```text
+------------------------------------------+
| demo        Serenay (TR) · Doruk (EN)    |
+------------------------------------------+
|                                          |
|  Serenay  14:02:11                       |
|  Hello, let's start the meeting.         |
|                                          |
|  Doruk (you)  14:02:20                   |
|  Sure, I can take the first topic.       |
|                                          |
+------------------------------------------+
| (banner: errors and status)              |
|   (   Microphone   )   [End meeting]    |
+------------------------------------------+
```

The subtitle list auto-scrolls to the newest line. The user's own lines come from `transcript`, other people's lines from `translation`.

Stage (`/room/<id>/stage`, T-39): the projector page. Joins as `stage`. The live caption is at least 56 px at 1920x1080 (68 px, stepping down to 60 and 56 for long sentences) and everything scales with the screen. The speaker's name and colour, the spoken language and its translation side by side (the pair comes from the room's languages and can be switched with the `TR ⇄ EN` button when there are more than two; the button lists every room language, the pair in use first and highlighted, for example `TR ⇄ EN | DE`), the two lines before it fading above, new lines sliding in (reduced motion: in place), a "Listening" pulse after 7 s of silence, the live audience counter ("52 reading in Türkçe · 23 in English · 5 in Deutsch", and a total line such as "80 people reading live" only when more than one language is counted), the QR code in the bottom-left corner and the reaction lane on the right edge. A live caption that does not fit its space shrinks in steps (down to 60 percent) and drops the history lines instead of running under the top bar or the QR card. In a narrow window (under 700 px, for example a phone) the page scales from 760 px, the two languages stack and the QR card is hidden.

Room: camera tiles and button (T-50): when a speaker turns the camera on (the camera button in the control dock, or `V`), the room shows a grid of 16:9 video tiles above the live captions, at most 6. Your own tile comes first and is mirrored; everyone else's shows a name and a language chip on a dark gradient. People without a camera get an avatar tile with their initials. A tile glows in the speaker's tint while that person talks (the T-42 signal). Wide screens use 1 to 4 columns (3 columns for 5 and 6 tiles); screens under 640 px use 2 columns, or 3 for 5 and 6 tiles; a last row that is not full is centred. A tile says "Connecting", "Reconnecting" or "Video unavailable" with a Reconnect button while its video is not there. The camera button has honest states: off, starting, on (amber dot), blocked, no camera or insecure page (phones need the https tunnel), busy, and room limit (`MAX_CAMERAS`, default 4); a problem opens a one-sentence note with Try again where that helps. The captions keep their cinema look and are never covered, and a room without a camera is exactly the room of before. Video travels peer to peer between speakers (WebRTC mesh); the server only relays signaling (section 6). The camera mesh carries video only.

Room: people panel (T-59): the head count in the top bar is a button (shortcut `P`) that opens a list of everyone in the room: you first, then whoever is talking, then join order. Each row shows the avatar in the person's tint, the name ("You" for yourself), the language, a camera icon when their camera is on, the mic badge (speaking, listening or mic off, as each person reports it), and "Joined 3 min ago" as seen by this browser (people already there when you came in read "Here before you"; the server sends no join time). From 1024 px it is a non-modal 340 px drawer on the right that ends above the assistant corner card; captions, dock and video tiles make room for it. Below 1024 px it is a modal bottom sheet (at most 70% of the height) that keeps keyboard focus inside. Escape, the close button or a click outside closes it, and focus goes back to where it was.

Room: text chat (T-60): the chat button in the dock (shortcut `C`; on phones it sits in the More menu) opens a chat where everyone writes in their own language and reads every message in theirs, translated once per language by the same translator as the captions. Messages are grouped by sender, your own on the right; a translated message has a "Show original" link that shows what was typed, per message. A message whose translation failed shows the original with "Not translated". Enter sends, Shift+Enter adds a line; a counter appears near the 500-character limit. While the chat is closed the dock button (phones: the More button) shows how many messages came in from others. Past `CHAT_PER_MINUTE` the panel shows a calm note and puts the refused message back in the field, with no red banner. It takes the people panel's place (only one of the two is open): from 1024 px a non-modal 360 px drawer on the right that ends above the assistant card and stays open while you use the room; below 1024 px a modal bottom sheet that closes on a tap outside. Late joiners read the history (at most `MAX_CHAT_HISTORY`) in their language. Audience phones and the stage never show chat. The chat is in the `txt` transcript download and in the end-of-meeting summary, never in `srt` or `vtt`.

Live voice (`frontend/lib/rtc/voice*.ts`, `components/VoiceAudio.tsx`): remote participants hear each other like in Meet. Every speaker opens one audio-only WebRTC connection to every other speaker (up to the room's 6 speakers, camera on or off), separate from the camera mesh and signaled with `channel: "voice"`. The smaller participant id always offers, so offers never collide; the line is created at join and stays open, and the microphone is plugged in and out with `replaceTrack` (mic off = nothing is sent, no renegotiation). The track is the one `useHandsFreeMic` already opened (the browser asks once), now captured with echo cancellation, noise suppression and auto gain; captions and translation still segment the same stream. Remote voices play through hidden `<audio autoplay>` elements; if the browser blocks autoplay a "Click to enable audio" pill appears and any tap or key press retries. The header's **Hear voices** button (default on) mutes the other speakers for in-person demos, and the voices duck to 25% while a read-aloud clip plays. The stage and the audience phones stay silent (the projector shares the hall). Without a TURN server some network pairs cannot connect, as with video.

Stage: speaker video (T-51): the projector page also receives the speakers' video (receive only: it never opens a camera, never sends a track and never asks for permission). The current speaker's face is shown in a 16:9 box above the giant captions, centred in the free middle of the header band (room name left, language switch right), about 296 px high at 1920x1080 and at most 31 percent of the screen height; under 700 px of height it is at most 30 percent or 18 rem. The box has a rounded corner, a hairline border, a soft shadow, a ring in the speaker's tint (the colour of their name in the captions), the name and language chip bottom-left on a dark gradient and a small amber "live" dot. Who is featured, in this order: (1) someone speaking now (phase `speaking`), the one who started last; (2) the author of the newest caption (by participant id, not by name) for 6 s after it arrived; (3) the person on screen now, while their video exists; (4) the first camera that has a video. Only people with an arrived video can be featured. Anti-flicker: a new speaker must have been speaking 350 ms before they replace the current person, the current person stays at least 1.5 s, and if the current video disappears the switch is immediate. Two stacked video layers cross-fade in 250 ms (instant with reduced motion); the new layer is shown only after its first frame played, so there is never a black box or a spinner, and the box takes no room (and the page is exactly the page of before, with no `.st-video` element) while no video plays. The giant captions keep their size tiers. The QR tile scales with the screen so a 720p projector keeps room for the captions.

Audience page (`/listen/<id>`, T-40): what the QR code opens, a light phone page. Pick a language (three large buttons), optional name, then live captions full screen in that language, an "Original" toggle, the summary when the meeting ends, and the five reaction buttons in a dock at the bottom. It joins as `viewer`, reconnects by itself after a lost connection and remembers the language for the tab. The QR code encodes `<page origin>/listen/<room>`, so behind the T-33 tunnel it is the public https address.

Reactions (T-44): the five buttons send `react`; the stage floats every `reaction` batch up the right edge (at most 10 emojis per batch, the rest are counted, and a big "×N" burst when 14 or more arrive in one batch). With `prefers-reduced-motion` the stage shows running counters instead.

End-of-meeting screen (same route, shown after `meeting_ended`):

```text
+------------------------------------------+
|  Meeting ended                           |
|  Summary          (Basic summary label)  |
|  The team agreed to ...                  |
|  Action items                            |
|   - Doruk: send the slides               |
|   - Serenay: book the room               |
|                                          |
|  [ Download transcript ]  [ Leave ]      |
+------------------------------------------+
```

Live highlights (T-34): the room shows "Highlights (auto-detected)" (desktop: in the right rail; phones: a one-row "Highlights · N" strip above the talk button). Decisions, action items, questions and dates are picked out of the captions by plain English and Turkish word rules in the browser (`frontend/lib/highlights.ts`); a click scrolls to the caption. The recap lists them again, apart from the backend summary. No backend or protocol change.

## 13. Approaches considered

| Decision | Chosen | Rejected | Why |
| --- | --- | --- | --- |
| Voice between people | None (translation screen only) | WebRTC / LiveKit voice rooms | Doubles the project and none of it is generative AI. The owner asked for a boring architecture. |
| Camera between people | WebRTC mesh, video only (T-49) | An SFU or media server (LiveKit, mediasoup) | A peer-to-peer mesh of at most 4 cameras needs no media server, only a relay on the existing room socket. |
| Voice between people | A separate audio-only WebRTC mesh between speakers, "Hear voices" switch, silent stage | Audio inside the camera links, an SFU | Participants are remote now and must hear each other. A separate mesh works with the camera off and leaves the proven video code untouched; the switch and the silent stage avoid echo when people share a hall. |
| Recognition style | Hands-free: one tap turns listening on, voice-activity detection cuts one utterance per sentence | Continuous streaming recognition; push-to-talk (hold a button) | Streaming Whisper needs chunk stitching and is hard to debug. Whole sentences translate better. Push-to-talk was built first and dropped: the first press triggers the permission prompt, which steals the release, so short or interrupted holds were discarded without any message. |
| STT library | faster-whisper (CTranslate2) | openai-whisper on PyTorch | faster-whisper documents up to 4x speed on the same models, lower memory, int8 on CPU, and no system FFmpeg needed (PyAV bundles it). Useful for Windows laptops. openai-whisper stays as a documented alternative since it is the original PyTorch code. Both are MIT licensed. |
| Translation | NLLB-200 distilled 600M | Whisper's own translate task, Google Translate API | Whisper translation only targets English. NLLB covers TR to EN and EN to TR and any third language with the same code path. License is CC-BY-NC, fine for a course. |
| Audio transport | base64 in JSON | Binary WebSocket frames, HTTP upload | One message shape, easy to test with `TestClient`. |
| State | In-memory dict | SQLite, Redis | Demo scope, no auth, no persistence needed. |
| Summary LLM | Gemini API free tier, extractive fallback | Local LLM via Ollama | A local LLM adds another multi-GB download for five laptops. The extractive fallback keeps the demo working with no key and no network. |
| TTS | ElevenLabs, one pre-made voice, added last | Voice cloning, local TTS | The owner decided: no cloning, TTS last. |
| Frontend/back split | Next.js + FastAPI | Single Next.js app calling Python | The models are Python; the split keeps each side simple. |

## 14. Code interfaces (names shared by all tasks)

`docs/PLAN.md` gives the full signature of each name inside the task that creates it. This list is the index; if a name changes, change it here and in that task in the same pull request.

Backend (`backend/app/`):

| Module | Public names |
| --- | --- |
| `main.py` | `create_app`, `app`, `send_json` |
| `config.py` | `Settings`, `get_settings` |
| `languages.py` | `Language`, `LANGUAGES`, `UnsupportedLanguage`, `get_language`, `enabled_languages` |
| `protocol.py` | `ErrorCode`, `ProtocolError`, `JoinMessage`, `UtteranceMessage`, `EndMeetingMessage`, `LeaveMessage`, `ParticipantInfo`, `JoinedMessage`, `ParticipantsMessage`, `TranscriptMessage`, `Timings`, `TranslationMessage`, `TtsAudioMessage`, `SummaryMessage`, `MeetingEndedMessage`, `ErrorMessage`, `parse_client_message`, `validate_join`, `to_json` |
| `rooms.py` | `Send`, `Participant`, `TranscriptEntry`, `RoomError`, `Room`, `RoomManager` |
| `services.py` | `Services`, `build_services` |
| `stt.py` | `TranscriptResult`, `AudioDecodeError`, `Transcriber`, `MockTranscriber`, `FasterWhisperTranscriber`, `get_transcriber` |
| `translate.py` | `Translator`, `MockTranslator`, `NllbTranslator`, `get_translator` |
| `pipeline.py` | `process_utterance`, `get_model_semaphore` |
| `transcript_export.py` | `render_transcript_txt` |
| `summary.py` | `SummaryResult`, `extractive_summary`, `extract_action_items`, `build_prompt`, `parse_summary_text`, `summarize_meeting` |
| `tts.py` | `TtsError`, `Synthesizer`, `MockSynthesizer`, `ElevenLabsSynthesizer`, `get_synthesizer` |

Frontend (`frontend/lib/` and `frontend/components/`):

| File | Public names |
| --- | --- |
| `lib/config.ts` | `BACKEND_WS_URL`, `BACKEND_HTTP_URL`, `TTS_ENABLED`, `DEMO_ENABLED` |
| `lib/protocol.ts` | message types, `ServerMessage`, `parseServerMessage`, `buildJoinMessage`, `buildUtteranceMessage`, `buildEndMeetingMessage`, `buildLeaveMessage` |
| `lib/languages.ts` | `LANGUAGES` (`tr`, `en` until T-22), `languageLabel` |
| `lib/roomState.ts` | `SubtitleLine`, `SocketStatus`, `RoomState`, `initialRoomState`, `roomReducer` |
| `lib/demo.ts`, `lib/useDemoRoom.ts` | `DEMO_SELF_ID`, `DEMO_SCRIPT`, `DEMO_SUMMARY`, `useDemoRoom` (dev-only fake room at `/room/demo?demo=1`) |
| `lib/session.ts` | `JoinInfo`, `saveJoinInfo`, `loadJoinInfo`, `readJoinInfoRaw`, `parseJoinInfo` |
| `lib/useRoomSocket.ts` | `RoomApi`, `useRoomSocket` (returns `sendUtterance`, `endMeeting`, `leave`, `reconnect`, `clearError`) |
| `lib/audio.ts` | `MIME_CANDIDATES`, `pickMimeType`, `blobToBase64`, `MAX_RECORD_SECONDS` |
| `lib/useRecorder.ts` | `RecordedAudio`, `RecorderState`, `useRecorder` |
| `lib/joinValidation.ts` | `JoinErrors`, `validateJoinInput` |
| `lib/subtitles.ts` | `formatTime` |
| `lib/transcriptUrl.ts` | `buildTranscriptUrl` |
| `lib/summaryLabel.ts` | `summaryLabel` |
| `lib/errorMessages.ts` | `friendlyError`, `recorderMessage`, `isJoinErrorCode` |
| `lib/audioQueue.ts` | `AudioQueue`, `toDataUrl` |
| `components/` | `JoinForm`, `CaptionSample`, `RoomClient`, `RoomScreen`, `SubtitleList`, `ParticipantList`, `MicControl` (markup only; logic in `lib/useHandsFreeMic.ts` and `lib/segmenter.ts`), `ErrorBanner`, `MeetingEndedPanel` (T-19) |

Evaluation (`backend/eval/`): `metrics.py` (`normalize_text`, `compute_wer`, `compute_bleu`, `summarize_latencies`), `run_wer.py`, `run_bleu.py`, `run_latency.py`.
