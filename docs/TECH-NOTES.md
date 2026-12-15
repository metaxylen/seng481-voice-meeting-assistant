# Tech notes: facts the plan relies on

Every fact has a source URL that was opened while writing this file (2026-12-05). Facts marked **not verified, check on first real run** were not found in the opened sources; the task that depends on them says how to check. Prices, model ids and free-tier limits change: re-check a number before relying on it for a decision.

## 1. Speech-to-text: Whisper and faster-whisper

| Fact | Source |
| --- | --- |
| Whisper is a general-purpose multilingual speech recognition model; code and weights are MIT licensed. | https://github.com/openai/whisper (README, "License") |
| openai-whisper install: `pip install -U openai-whisper`. It needs the `ffmpeg` command-line tool (`brew install ffmpeg` on macOS, `choco install ffmpeg` or `scoop install ffmpeg` on Windows). It may need Rust if `tiktoken` has no wheel for your platform. The codebase is expected to work with Python 3.8-3.11. | https://github.com/openai/whisper (README, "Setup") |
| Model sizes: `tiny` 39 M parameters, `base` 74 M, `small` 244 M, `medium` 769 M, `large` 1550 M, `turbo` 809 M. Required VRAM about 1, 1, 2, 5, 10, 6 GB. `turbo` is not trained for translation. | https://github.com/openai/whisper (README, "Available models and languages") |
| `model.transcribe()` reads the audio and processes it with a sliding 30-second window. This is why the plan caps one utterance at 30 s. | https://github.com/openai/whisper (README, "Python usage") |
| faster-whisper is a reimplementation of Whisper on CTranslate2, "up to 4 times faster than openai/whisper for the same accuracy while using less memory", with 8-bit quantization on CPU and GPU. Install: `pip install faster-whisper`. Requires Python 3.9 or greater. | https://github.com/SYSTRAN/faster-whisper (README) |
| faster-whisper does not need FFmpeg on the system: audio is decoded with PyAV, which bundles the FFmpeg libraries. `decode_audio` accepts a path or a file-like object and resamples to 16 kHz mono by default. | https://github.com/SYSTRAN/faster-whisper (README, "Requirements") and https://github.com/SYSTRAN/faster-whisper/blob/master/faster_whisper/audio.py |
| CPU usage: `WhisperModel("small", device="cpu", compute_type="int8")`; `segments, info = model.transcribe(audio, beam_size=5)`. `segments` is a generator, transcription runs only when you iterate it (`list(segments)`). | https://github.com/SYSTRAN/faster-whisper (README, "Usage") |
| The built-in Silero VAD filter is switched on with `vad_filter=True` and removes long silences. | https://github.com/SYSTRAN/faster-whisper (README, "VAD filter") |
| `WhisperModel.transcribe` takes `audio: Union[str, BinaryIO, np.ndarray]` and `language: Optional[str]`. | https://github.com/SYSTRAN/faster-whisper/blob/master/faster_whisper/transcribe.py |
| GPU use needs NVIDIA cuBLAS and cuDNN 9 for CUDA 12. The plan runs on CPU, so this is optional. Benchmark in the README (13 min of audio, small model, CPU, Intel i7-12700K, 8 threads): openai/whisper fp32 6m58s, faster-whisper fp32 2m37s, faster-whisper int8 1m42s. | https://github.com/SYSTRAN/faster-whisper (README, "Benchmark") |
| Models load by size name (`"small"`) and are downloaded automatically from the Hugging Face Hub. | https://github.com/SYSTRAN/faster-whisper (README, "Model conversion" section) |
| First-run download sizes of the converted `model.bin` files: `tiny` 75.5 MB, `base` 145.2 MB, `small` 483.5 MB, `medium` 1,527.9 MB (bytes from the Hub API: 75538270, 145217532, 483546902, 1527906378). | https://huggingface.co/api/models/Systran/faster-whisper-small?blobs=true (same URL pattern for `tiny`, `base`, `medium`) |
| The `faster-whisper` repository is MIT licensed. The converted model repos on the Hub carry no license field in the Hub API; they are conversions of the MIT-licensed Whisper weights. | https://raw.githubusercontent.com/SYSTRAN/faster-whisper/master/LICENSE and https://huggingface.co/api/models/Systran/faster-whisper-small |
| Choice made in this project: faster-whisper, because of the documented speed and memory advantage, int8 on CPU, and no system FFmpeg install (helps Windows laptops). openai-whisper stays a documented alternative. | DESIGN.md section 13 |
| Apple Silicon GPU (Metal) use by faster-whisper: **not verified**, not stated in the README. The plan assumes CPU only (`WHISPER_DEVICE=cpu`). CTranslate2 itself lists `mps (experimental)` as a device, but faster-whisper was not tried with it. | https://opennmt.net/CTranslate2/python/ctranslate2.Translator.html |
| (T-32) `WhisperModel(..., cpu_threads=N)` sets the CPU threads (0 = default); `model.transcribe(..., beam_size=1)` is greedy decoding; `beam_size` defaults to 5. | https://github.com/SYSTRAN/faster-whisper/blob/master/faster_whisper/transcribe.py |
| (T-32) On an Apple M4 Pro, `small` with `compute_type="float32"` and `beam_size=1` took a median 450 ms for a 2 to 3 s clip; `int8` with `beam_size=5` took 966 ms. CTranslate2 lists `int8`, `int8_float32` and `float32` for the Apple CPU build, and its quantization guide says the compute type decides speed and size. On x86 laptops `int8` is the fast choice, so the default is chosen by platform. | measured, `docs/EVALUATION.md` "Latency after T-32"; https://opennmt.net/CTranslate2/quantization.html |

## 2. Translation: NLLB-200

| Fact | Source |
| --- | --- |
| Model `facebook/nllb-200-distilled-600M`: translation model for 200 languages; license **CC-BY-NC 4.0** (non-commercial; fine for a course project). Out-of-scope: it is a research model not released for production, trained with inputs up to 512 tokens, intended for single-sentence translation, not document translation. | https://huggingface.co/facebook/nllb-200-distilled-600M (model card; raw: https://huggingface.co/facebook/nllb-200-distilled-600M/raw/main/README.md) |
| Language codes use the FLORES-200 format, for example `tur_Latn` (Turkish), `eng_Latn` (English), `deu_Latn` (German), `fra_Latn` (French), `spa_Latn` (Spanish). The model card's `language_details` list contains the full set. | https://huggingface.co/facebook/nllb-200-distilled-600M/raw/main/README.md |
| Usage with transformers: `AutoTokenizer.from_pretrained(...)`, `AutoModelForSeq2SeqLM.from_pretrained(...)`, `tokenizer(text, return_tensors="pt")`, `model.generate(**inputs, forced_bos_token_id=tokenizer.convert_tokens_to_ids("fra_Latn"), max_length=30)`, `tokenizer.batch_decode(..., skip_special_tokens=True)`. For non-English source text set `src_lang` on the tokenizer. | https://github.com/huggingface/transformers/blob/main/docs/source/en/model_doc/nllb.md |
| Files in the repo (bytes from the Hub API): `pytorch_model.bin` 2,460,457,927 (about 2.46 GB), `tokenizer.json` 17,331,176, `sentencepiece.bpe.model` 4,852,054. First load downloads about 2.5 GB. | https://huggingface.co/api/models/facebook/nllb-200-distilled-600M?blobs=true |
| `HF_HOME` sets the Hugging Face cache root; the model cache is `$HF_HOME/hub` by default (`HF_HUB_CACHE`). | https://huggingface.co/docs/huggingface_hub/package_reference/environment_variables |
| PyTorch: "Latest Stable PyTorch requires Python 3.11 or later"; recommended Python 3.10-3.14 on macOS; Windows supports 3.10-3.14. This is why the plan uses Python 3.11. | https://pytorch.org/get-started/locally/ |
| MPS (Apple GPU) speed and correctness for NLLB: with transformers on the M4 Pro, MPS was 143 ms against 205 ms on CPU per sentence (T-32), too small a gain to leave the portable CPU default. | measured, `docs/EVALUATION.md` |
| (T-32) NLLB through CTranslate2: convert once with `ct2-transformers-converter --model facebook/nllb-200-distilled-600M --output_dir <dir> --quantization int8` (needs `transformers>=4.21.0`), load the Hugging Face tokenizer with `src_lang`, pass the source as tokens and the target language code as `target_prefix=[[tgt_lang]]` to `translate_batch`, and drop the first target token (the language code) from the hypothesis. The converted `int8` folder is about 600 MB. The app does this in `Ct2NllbTranslator` and converts by itself on first start (about 10 s). | https://opennmt.net/CTranslate2/guides/transformers.html (section NLLB) |
| (T-32) `ctranslate2.Translator(path, device, compute_type, inter_threads=1, intra_threads=0)`: `intra_threads` is the number of CPU threads for one translation (0 = default); `translate_batch` takes `beam_size` (default 2) and `max_decoding_length` (default 256). On the M4 Pro 4 threads beat 8 and 12 (12 threads had outliers above 1 s); `beam_size` 2 cost 55 ms more than greedy and 4 gave no gain. | https://opennmt.net/CTranslate2/python/ctranslate2.Translator.html ; measured, `docs/EVALUATION.md` |
| (T-32) Prebuilt CTranslate2 binaries support x86-64 (SSE 4.1 and up) and ARM64 CPUs, so the CTranslate2 NLLB path works on Windows, Linux and macOS CPUs; the app falls back to the transformers NLLB (`NLLB_ENGINE=transformers`) if CTranslate2 cannot load or convert. | https://opennmt.net/CTranslate2/hardware_support.html |

## 3. Backend: FastAPI WebSockets

| Fact | Source |
| --- | --- |
| Add the `websockets` library to use WebSockets; `uvicorn[standard]` provides it. Endpoint pattern: `@app.websocket("/ws")`, `await websocket.accept()`, `await websocket.receive_text()`, `await websocket.send_text(...)`. | https://fastapi.tiangolo.com/advanced/websockets/ |
| When the connection closes, `receive_text()` raises `WebSocketDisconnect`; the docs show a `ConnectionManager` class with `connect`, `disconnect`, and broadcast for multiple clients. | https://fastapi.tiangolo.com/advanced/websockets/ ("Handling disconnections and multiple clients") |
| Tests use `TestClient` from `fastapi.testclient` and `client.websocket_connect("/ws")`. | https://fastapi.tiangolo.com/advanced/testing-websockets/ |

## 4. Browser audio

| Fact | Source |
| --- | --- |
| `MediaRecorder.start(timeslice)`: with a timeslice the media is captured in chunks of that many ms; without it, in one single chunk. `stop()` fires a final `dataavailable` event with the blob. Events: `dataavailable`, `error`, `pause`, `resume`, `start`. | https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder |
| `MediaRecorder.isTypeSupported(mimeType)` returns `true` if the browser can record that MIME type; the MDN example probes `audio/webm`, `audio/webm;codecs=opus`, `video/mp4`, and others. The plan probes in order `audio/webm;codecs=opus`, `audio/webm`, `audio/mp4`, `audio/ogg;codecs=opus`. | https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/isTypeSupported_static |
| `AnalyserNode.getFloatTimeDomainData(array)` copies the current waveform (time-domain samples, -1 to 1) into a `Float32Array`; the hands-free mic reads it every 50 ms and takes the RMS as the level. An `AudioContext` created without a user gesture can start suspended, so `resume()` is called in the tap handler. Verified in the real run of branch `fix/hands-free-room`. | https://developer.mozilla.org/en-US/docs/Web/API/AnalyserNode/getFloatTimeDomainData |
| The `MediaRecorder()` constructor takes a `mimeType` option; when you ask for `video/mp4` the data is stored in an MP4 wrapper. Default `mimeType` is chosen by the browser. | https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/MediaRecorder |
| Which MIME type each browser actually produces (Chrome and Firefox WebM/Opus, Safari MP4) is **not verified, check on first real run** in the opened sources. Task T-13 records the real values per browser; task T-05 proves the backend decodes them. | n/a |
| `getUserMedia` works only in secure contexts: HTTPS, or a page loaded from `localhost`; on plain HTTP over a LAN address `navigator.mediaDevices` is `undefined`. A denied permission rejects with `NotAllowedError`. | https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia |

## 5. Frontend: Next.js

| Fact | Source |
| --- | --- |
| Minimum Node.js version 20.9. Supported browsers: Chrome 111+, Edge 111+, Firefox 111+, Safari 16.4+. | https://nextjs.org/docs/app/getting-started/installation |
| `pnpm create next-app@latest my-app --yes` (npm equivalent: `npx create-next-app@latest my-app --yes`): `--yes` skips prompts with saved preferences or defaults: TypeScript, Tailwind CSS, ESLint, App Router, Turbopack, import alias `@/*`; the recommended defaults use no `src/` directory and include an `AGENTS.md` for coding agents. | https://nextjs.org/docs/app/getting-started/installation |
| `package.json` scripts: `"lint": "eslint"`. | https://nextjs.org/docs/app/getting-started/installation ("Set up linting") |
| The npm form of the command is the usual equivalent of the pnpm form shown in the docs; the docs page offers a package-manager switch (pnpm, npm, yarn, bun). | same page |

## 6. Evaluation libraries

| Fact | Source |
| --- | --- |
| jiwer computes WER, MER, WIL, WIP, CER. Install: `pip install jiwer`. `from jiwer import wer; wer(reference, hypothesis)`. Since version 4.0 empty references are allowed. Apache-2.0. | https://github.com/jitsi/jiwer (README) |
| sacreBLEU: `pip install sacrebleu`; `sacrebleu.corpus_bleu(sys, refs)`; `from sacrebleu.metrics import BLEU, CHRF, TER`; expects detokenized text; default tokenizer `13a`; share the version signature (for example `nrefs:1\|case:mixed\|eff:no\|tok:13a\|smooth:exp\|version:2.0.0`) with every score. | https://github.com/mjpost/sacrebleu (README) |

## 7. Summary LLM: Gemini API (chosen free option)

| Fact | Source |
| --- | --- |
| A free tier exists with "free input & output tokens" and limited access to certain models; free-tier content "used to improve our products". The model `gemini-4-hydrogen` lists "Free of charge" input and output on the Free tier; other models listed (for example Gemini 4 Carbon, Neon, Argon) are not available on the Free tier. | https://ai.google.dev/gemini-api/docs/pricing |
| Python quickstart: `pip install -U google-genai`; `from google import genai`; `client = genai.Client()`; `client.interactions.create(model="gemini-4-hydrogen", input="...")`; `.output_text`. The client reads `GEMINI_API_KEY`; create a key at https://aistudio.google.com/apikey. | https://ai.google.dev/gemini-api/docs/quickstart |
| Rate limits apply per project, not per API key; requests-per-day quotas reset at midnight Pacific time. The numeric free-tier limits for `gemini-4-hydrogen` are shown in Google AI Studio and were **not** read here; the plan sends one request per language at meeting end, so volume is tiny. | https://ai.google.dev/gemini-api/docs/rate-limits |
| Re-checked 2026-12-05 on the official quickstart: it shows `client.interactions.create(model="gemini-4-hydrogen", input=...)` and `interaction.output_text`, so the model id and call shape in this plan match the docs at that date. If the id is rejected later, open the pricing page above, pick a model that is free of charge, set `GEMINI_MODEL` in your local `.env` and tell the team. | https://ai.google.dev/gemini-api/docs/quickstart |
| The models page lists `gemini-4-hydrogen` as model code, and the pricing page shows it as "Free of charge" for input and output on the Free tier (grounding with Google Search is not available on the Free tier). Checked again 2026-12-05 by reading both pages. | https://ai.google.dev/gemini-api/docs/models and https://ai.google.dev/gemini-api/docs/pricing |
| Model names change quickly. `GEMINI_MODEL` is an environment variable so a rename needs no code change. The no-key fallback (extractive summary, T-18) keeps the demo working if the key, quota or model fails. | DESIGN.md sections 10 and 13 |

## 8. Text-to-speech: ElevenLabs

| Fact | Source |
| --- | --- |
| Endpoint: `POST https://api.elevenlabs.io/v1/text-to-speech/:voice_id`; header `xi-api-key`; body field `model_id` (default `eleven_multilingual_v2`); query `output_format` (default `mp3_44100_128`). | https://elevenlabs.io/docs/api-reference/text-to-speech/convert |
| Model ids listed: `eleven_v4`, `eleven_v4_turbo`, `eleven_v3`, `eleven_v3_conversational`, `eleven_multilingual_v2`, `eleven_flash_v2_5`. `eleven_multilingual_v2` lists `tr` and `en` among its languages; `eleven_flash_v2_5` ("ultra-fast, real-time", about 100 ms) supports the same languages as `eleven_multilingual_v2`. | https://elevenlabs.io/docs/overview/models |
| Python SDK: `pip install elevenlabs`; `from elevenlabs.client import ElevenLabs`; reads `ELEVENLABS_API_KEY` from the environment; `elevenlabs.text_to_speech.convert(voice_id=..., text=..., model_id=..., output_format="mp3_44100_128")` returns audio chunks. | https://github.com/elevenlabs/elevenlabs-python (README) |
| Quickstart: store the key as `ELEVENLABS_API_KEY` in a `.env` file; the example voice id is `JBFqnCBsd6RMkjVDRZzb` ("George"). | https://elevenlabs.io/docs/eleven-api/quickstart |
| Free tier (API): 10,000 characters on Eleven v4, v3 and Multilingual v2 and 20,000 on Turbo-class models (about 10 minutes of speech). **Voice Library voices cannot be used through the API on the Free plan.** List price for paid use: $0.08 per 1,000 characters on v4, v3 and Multilingual v2; $0.04 on the Turbo and Flash models. | https://elevenlabs.io/pricing/api |
| Whether `JBFqnCBsd6RMkjVDRZzb` ("George") counts as a pre-made voice usable on the Free plan: **not verified, check on first real run**. Task T-23 step 4 checks it with one real call; if it is refused, pick a pre-made voice from the dashboard and set `ELEVENLABS_VOICE_ID`. | n/a |
| What the API does when the free characters run out (error code, status): **not verified, check on first real run**, not found in the opened pages. The backend treats any TTS exception as "no audio" and the subtitles continue (T-24, T-25). | n/a |
| Key handling: keep the key only in the local, git-ignored `backend/.env`; `.env.example` shows names only. | https://elevenlabs.io/docs/eleven-api/quickstart |

## 9. Agent instructions, Git and GitHub

| Fact | Source |
| --- | --- |
| Claude Code imports files from a `CLAUDE.md` with `@path/to/file`; relative paths resolve from the file that holds the import; imports can nest up to four hops; imports are skipped inside code spans and code blocks. | https://code.claude.com/docs/en/memory ("CLAUDE.md files", imports) |
| To share one `AGENTS.md` with other tools, put a `CLAUDE.md` next to it that starts with `@AGENTS.md` and add Claude-specific lines below. On Windows prefer the import over a symlink. The doc suggests keeping CLAUDE.md under about 200 lines. | https://code.claude.com/docs/en/memory ("Share one file with other coding tools") |
| Project skills live at `.claude/skills/<skill-name>/SKILL.md`. | https://code.claude.com/docs/en/skills |
| AGENTS.md is "a README for agents": a predictable place for build steps, tests and conventions; works with many agents (Codex, Cursor, Gemini CLI, Copilot coding agent, and others). | https://agents.md/ |
| Branch protection: available in public repositories with GitHub Free; in public **and private** repositories only with GitHub Pro, Team or Enterprise. The repo is public, so branch protection is available, but it stays off for `main` because claim and DONE commits are pushed directly (a protected `main` would reject every teammate's claim push). The rules in AGENTS.md section 6 are conventions, not server rules. | https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches |
| `gh pr create` flags: `--base`, `--title`, `--body`, `--body-file`, `--fill`, `--template`, `--web`. | https://cli.github.com/manual/gh_pr_create |
| `gh pr merge --squash --delete-branch`. | https://cli.github.com/manual/gh_pr_merge |
| `gh auth login`; `gh auth setup-git` sets the GitHub CLI as git's credential helper. | https://cli.github.com/manual/gh_auth_login and https://cli.github.com/manual/gh_auth_setup-git |
| Web UI way to open a PR: on the repo page click "Compare & pull request" in the yellow banner above the file list. | https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/creating-a-pull-request |
| A PR template is picked up from `.github/pull_request_template.md`. | https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/creating-a-pull-request-template-for-your-repository |
| GitHub Actions Python: `actions/setup-python` selects the Python version for a job. | https://docs.github.com/en/actions/use-cases-and-examples/building-and-testing/building-and-testing-python |

## 10. Install commands for the README

| Fact | Source |
| --- | --- |
| Homebrew formulae exist: `git` 2.56.1, `gh` 2.106.1, `python@3.11` 3.11.18, `node` 26.14.0 (current), `ffmpeg` 9.1. `node@22` is marked deprecated in Homebrew, so the README uses `node`. | https://formulae.brew.sh/api/formula/python@3.11.json (same pattern for the others) |
| winget packages exist in the community repo: `Git.Git`, `GitHub.cli`, `Python.Python.3.11` (latest 3.11.9), `OpenJS.NodeJS.LTS`. | https://github.com/microsoft/winget-pkgs/tree/master/manifests (checked through the GitHub API) |
| ffmpeg download page (only needed for `openai-whisper`): `brew install ffmpeg`, `choco install ffmpeg`, `scoop install ffmpeg` from the Whisper README above; ffmpeg's own page links builds. | https://ffmpeg.org/download.html |
| Installers: Python https://www.python.org/downloads/ ; Node https://nodejs.org/en/download ; Git https://git-scm.com/downloads | those pages (HTTP 200 checked) |

## 11. AGENTS.md examples consulted for structure

Chosen because they are large, active projects whose `AGENTS.md` files were fetched and read on 2026-12-05.

| Repo | Stars (2026-12-05) | What was used |
| --- | --- | --- |
| https://github.com/huggingface/transformers/blob/main/AGENTS.md | about 170k | A short "Commands" block first; "Agent files" section saying `CLAUDE.md` and `GEMINI.md` only import this file (the model for our `CLAUDE.md`); a "Before opening a PR" section with exact `gh` commands. |
| https://github.com/apache/airflow/blob/main/AGENTS.md | about 48k | Sections in order: environment setup, commands, repository structure, coding standards, testing standards, commits and PRs, boundaries. Used as the section order for `AGENTS.md`. |
| https://github.com/vercel/next.js/blob/canary/AGENTS.md | about 144k | Build and test command blocks with a one-line comment per command; testing section close to the commands. |

Not used: `openai/codex` and `fastapi/fastapi` have no `AGENTS.md` at the repo root (HTTP 404).

## 12. Expected disk and time (summary)

| Item | Size | When |
| --- | --- | --- |
| Whisper `base` (faster-whisper) | about 145 MB | first use of `base` (evaluation) |
| Whisper `small` (default) | about 484 MB | first real transcription |
| NLLB-200 distilled 600M | about 2.5 GB | first real translation |
| PyTorch + transformers + faster-whisper packages | several GB (not measured here) | `pip install -r requirements-models.txt` |

Check `df -h` before the first real run; keep at least 10 GB free.
