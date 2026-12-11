# Latency measurement notes

- Date: 2026-12-12
- Machine: CPU Apple M4 Pro (12 logical cores), RAM 24 GB, Darwin 27.2.0, Python 3.11.17
- Settings: Whisper base, small (cpu, int8), NLLB-200 600M (cpu), MODEL_CONCURRENCY=1, TTS off, real models (MOCK_MODELS off)
- Clips: 20 from data/wer/ (4.3 s of audio per clip on average), 3 runs each, so n = 60 per model; one uncounted warm-up utterance per language direction
- CPU load average (1, 5, 15 min) before the run: 3.95, 4.18, 4.31; after: 7.61, 5.51, 4.82
- Note: Other workers (sibling agent runs, Claude sessions) used the CPU during the run; numbers are a pessimistic, shared-machine measurement.
- Measured: server-side timings_ms (stt, translate, total) of the translation message.
- Not measured: browser recording, network, WebSocket transfer, text-to-speech, Gemini summary (no API keys).

| model | n | mean_ms | p50_ms | p90_ms | max_ms | stt_mean_ms | translate_mean_ms |
| --- | --- | --- | --- | --- | --- | --- | --- |
| base | 60 | 738 | 732 | 812 | 1055 | 429 | 308 |
| small | 60 | 1540 | 1449 | 1648 | 4265 | 1157 | 383 |

Target p50 total <= 3000 ms (DESIGN.md section 9): base: p50 732 ms -> MET; small: p50 1449 ms -> MET
