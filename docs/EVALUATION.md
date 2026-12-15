# Evaluation report

First evaluation of the voice meeting assistant: speech recognition (WER) for two Whisper sizes, translation quality (BLEU) for NLLB-200, and end-to-end latency through the real pipeline. Every number below is copied from `backend/eval/results/wer.csv`, `bleu.csv` and `latency.csv`.

**Read this first.** The WER and latency numbers come from 20 *synthetic* clips (macOS text-to-speech voices), not from human recordings, and the latency run happened on a busy laptop. Human recordings by at least 4 teammates are still open (T-26 Definition of done). Treat all results as indicative, not as final.

## Setup

| Item | Value |
| --- | --- |
| Machine (WER and latency runs) | Apple M4 Pro, 12 logical cores, 24 GB RAM, macOS (Darwin 27.2.0), Python 3.11.17 |
| Machine (BLEU run) | not recorded in `bleu.csv`; run by the T-27 author on their own machine |
| Speech to text | faster-whisper 1.2.1 (CTranslate2 4.9.2), models `base` and `small`, CPU, `int8`, `beam_size=5`, `vad_filter=True` |
| Translation | NLLB-200 distilled 600M (`facebook/nllb-200-distilled-600M`) on CPU, transformers 5.27.1, torch 2.15.0, `max_length=256` |
| Metric libraries | jiwer 4.0.0 (WER), sacrebleu 2.6.0 (BLEU) |
| Pipeline settings for latency | `MODEL_CONCURRENCY=1`, text-to-speech off, real models (`MOCK_MODELS` off) |
| Date | 2026-12-12 |

The Python package versions are those of the virtual environment used for the runs (the WER run used an environment without transformers and torch, with the same faster-whisper, jiwer and sacrebleu versions).

## Method

**WER (word error rate).** 10 Turkish and 10 English meeting sentences (`backend/eval/data/wer/references.csv`), one clip per sentence, 16 kHz mono WAV, 3.3 to 5.3 s each. `python -m eval.run_wer --models base small` transcribes every clip with the language given (no language detection), normalizes reference and hypothesis (Turkish-aware lower-casing, punctuation removed, spaces collapsed) and computes the corpus-level WER with jiwer. One untimed warm-up call keeps model loading out of `seconds_per_clip`. Numbers are not converted: Whisper writes "15" where the reference says "on beş", and that counts as an error.

**BLEU.** 30 Turkish-English sentence pairs (`backend/eval/data/bleu/pairs.csv`). `python -m eval.run_bleu` translates all 30 sentences in both directions with NLLB-600M and scores them against the single reference with sacrebleu on untokenized text. The signature is `nrefs:1|case:mixed|eff:no|tok:13a|smooth:exp|version:2.6.0`. The input is clean reference text, not Whisper output, so this measures the translator alone.

**Latency.** `python -m eval.run_latency --models base small --runs 3` starts the app in-process with real models, joins one `tr` and one `en` client, and sends each of the 20 clips 3 times (Turkish clips as the `tr` speaker, English clips as the `en` speaker), so n = 60 utterances per model, after one uncounted warm-up utterance per language direction. The clips average 4.3 s of audio, inside the 3 to 5 s range of DESIGN.md section 9. It reads `timings_ms.total` (utterance received to translation built, server side) from the `translation` messages and reports mean, p50, p90 (nearest rank) and max. Load average (1, 5, 15 min) was 3.95, 4.18, 4.31 before the run and 7.61, 5.51, 4.82 after: other agent sessions were using the CPU, so the numbers are a pessimistic, shared-machine measurement.

## Results

DESIGN.md section 9 sets one target: p50 total latency of about 3000 ms at most, for a 3 to 5 s utterance, with Whisper `small`. It sets no WER or BLEU target, so those rows have none.

| Metric | Configuration | Result | Test set | Target (DESIGN.md section 9) |
| --- | --- | --- | --- | --- |
| WER | Whisper base, Turkish | 23.3% | 10 synthetic clips | none set |
| WER | Whisper base, English | 10.5% | 10 synthetic clips | none set |
| WER | Whisper small, Turkish | 15.6% | 10 synthetic clips | none set |
| WER | Whisper small, English | 11.4% | 10 synthetic clips | none set |
| BLEU | NLLB-600M, tr->en | 46.22 | 30 sentences | none set |
| BLEU | NLLB-600M, en->tr | 32.0 | 30 sentences | none set |
| Latency p50 (total) | Whisper base + NLLB | 732 ms | 60 utterances (synthetic clips) | not defined for base (3000 ms is the small target) |
| Latency p90 (total) | Whisper base + NLLB | 812 ms | 60 utterances (synthetic clips) | none set |
| Latency p50 (total) | Whisper small + NLLB | 1449 ms | 60 utterances (synthetic clips) | at most about 3000 ms: met |
| Latency p90 (total) | Whisper small + NLLB | 1648 ms | 60 utterances (synthetic clips) | none set |

Latency breakdown (mean): base 429 ms speech to text + 308 ms translation; small 1157 ms speech to text + 383 ms translation. The slowest `small` utterance took 4265 ms (one outlier, probably CPU contention from other processes; not verified), above the 3000 ms line; `base` had a maximum of 1055 ms.

### Latency after T-32 (faster translation and speech-to-text)

A field run of the real browser flow had felt like 9 to 12 s per short sentence on the same laptop (measured on a busy machine: speech to text 3394 ms, translation 8894 ms). The original design (NLLB through plain transformers, Whisper beam 5, models loaded on first use) was therefore measured again on a fresh `uvicorn` and compared with the new set-up through the real WebSocket path. Same 10 WAV files (5 Turkish with `say -v Yelda`, 5 English with `say -v Samantha`, 1.7 to 3.3 s each), one `tr` and one `en` client, one uncounted warm-up utterance per direction, then every clip twice, per-clip numbers are the median of those 2 runs. Server-side `timings_ms`. Machine: Apple M4 Pro, 24 GB, load average about 5 to 10 from other agent sessions during both runs (so both columns are pessimistic and comparable, not idle-machine numbers).

| clip | audio sentence | before stt / translate / total (ms) | after stt / translate / total (ms) |
| --- | --- | --- | --- |
| tr0 | Gelecek hafta müşteriyle görüşmemiz var. | 1188 / 958 / 2147 | 515 / 227 / 743 |
| tr1 | Toplantıyı şimdi başlatalım. | 1186 / 675 / 1861 | 542 / 208 / 751 |
| tr2 | Yarınki sunum için slaytları hazırladım mı? | 1461 / 685 / 2147 | 557 / 285 / 842 |
| tr3 | Bütçe raporunu cuma gününe kadar göndereceğim. | 1544 / 1612 / 3157 | 546 / 215 / 763 |
| tr4 | Bu konuda herkesin fikrini almak istiyorum. | 1484 / 2940 / 4426 | 514 / 251 / 766 |
| en0 | We have a call with the customer next week. | 1169 / 632 / 1802 | 495 / 234 / 729 |
| en1 | Let us start the meeting now. | 1290 / 1179 / 2470 | 473 / 180 / 654 |
| en2 | Did you finish the slides for tomorrow's presentation? | 1390 / 1171 / 2562 | 502 / 266 / 769 |
| en3 | I will send the budget report by Friday. | 1067 / 362 / 1430 | 476 / 210 / 687 |
| en4 | I would like to hear everyone's opinion on this. | 1240 / 1185 / 2427 | 493 / 211 / 706 |
| **median of all 20 runs** | | 1244 / 719 / 2061 | 502 / 223 / 740 |
| max total | | 5008 | 868 |

The 9 to 12 s were **not reproduced** on a fresh uvicorn: the old set-up gave a median of 2061 ms here, but with a spread from 1430 to 5008 ms (translation alone 362 to 2940 ms for sentences of similar length). That spread, not the average, is what a live demo feels. The new set-up gave 654 to 842 ms for every clip (maximum of all 20 runs 868 ms).

Translation quality is unchanged in kind. Speech-to-text output before and after (the new run uses greedy decoding and float32):

| clip | transcript + translation before | transcript + translation after |
| --- | --- | --- |
| tr0 | Gelecek hafta müşteriyle görüşmemiz var. → We have a meeting with a client next week. | Gelecek hafta müşteriyle görüşmemiz var. → We have a meeting with a client next week. |
| tr1 | Toplantıyı şimdi başlatalım. → Let's start the meeting now. | Toplantıyı şimdi başlatalım. → Let's start the meeting now. |
| tr2 | Yarınki sunum için silah yıkları hazırladın mı? → Have you got the weapons stacks ready for tomorrow's presentation? | Yarınki sunum için silah yıkları hazırladın mı? → Have you prepared the weapons stacks for tomorrow's presentation? |
| tr3 | Bükçe raporunu cuma gününe kadar göndereceğim. → I'll send the department store report by Friday. | Büyükçe raporunu cuma gününe kadar göndereceğim. → I'll send your big report by Friday. |
| tr4 | Bu konuda herkesin fikrini almak istiyorum. → I want to get everyone's opinion on this. | Bu konuda herkesin fikrini almak istiyorum. → I want everyone's opinion on this. |
| en0 | We have a call with the customer next week. → Gelecek hafta müşteriyle görüşmemiz var. | We have a call with the customer next week. → Önümüzdeki hafta müşteriyle görüşmemiz var. |
| en1 | Let us start the meeting now. → Toplantıya şimdi başlayalım. | Let us start the meeting now. → Toplantıyı şimdi başlatalım. |
| en2 | Did you finish the slides for tomorrow's presentation? → Yarınki sunum için slaytları bitirdin mi? | Did you finish the slides for tomorrow's presentation? → Yarınki sunum için slaytları bitirdin mi? |
| en3 | I will send the budget report by Friday. → Cuma günü bütçe raporu göndereceğim. | I will send the budget report by Friday. → Cuma günü bütçe raporu göndereceğim. |
| en4 | I would like to hear everyone's opinion on this. → Bu konuda herkesin görüşünü duymak istiyorum. | I would like to hear everyone's opinion on this. → Bu konuda herkesin görüşünü duymak istiyorum. |

Only the words the old run already got wrong differ (`Bükçe` became `Büyükçe`; both are wrong for `Bütçe`, a known Whisper problem in `docs/DEMO.md`). The translator alone, on the 10 correct reference sentences: 7 of 10 outputs are character-identical to the old transformers output; the other 3 are equally good paraphrases ("Gelecek hafta" vs "Önümüzdeki hafta", "Toplantıya şimdi başlayalım" vs "Toplantıyı şimdi başlatalım", "I want to get everyone's opinion" vs "I want everyone's opinion"). BLEU on the 30 sentence pairs (same signature as above; `python -m eval.run_bleu` itself still uses the old transformers translator, so these were run with a short script calling `evaluate_bleu` on each translator): old transformers 46.22 (tr->en) / 32.0 (en->tr), which reproduces the table above; new CTranslate2 int8 beam 2 44.89 / 33.4; CTranslate2 int8 beam 1 46.8 / 30.35. Differences of 1 to 2 BLEU on 30 sentences are noise, the two directions average 39.1 for old and new.

What was tried, each as a stand-alone loop of 10 sentences times 3 runs on the same machine (median per sentence, load 3 to 20, so read the ratios, not the digits):

| Part | Setting | Median ms per call |
| --- | --- | --- |
| Translation | transformers fp32 CPU, default decoding (old) | 205 |
| Translation | transformers CPU, `num_beams=1`, `max_length=128` | 211 |
| Translation | transformers CPU, `num_beams=4` | 607 |
| Translation | transformers on MPS (Apple GPU), default / beams 4 | 143 / 223 |
| Translation | CTranslate2 int8, 4 threads, beam 1 / 2 / 4 | 168 / 223 / 250 |
| Translation | CTranslate2 int8, 8 threads, beam 1 / 2 / 4 | 146 / 214 / 255 |
| Translation | CTranslate2 int8, 12 threads, beam 1 / 2 / 4 | 205 / 303 / 339 (max 1063 ms) |
| Translation | CTranslate2 float32, 4 threads, beam 1 / 2 | 174 / 485 |
| Translation | CTranslate2 on MPS (experimental), float16, one sentence | about 95 |
| Speech to text | small int8, beam 5, default threads (old) | 966 to 994 |
| Speech to text | small int8, 8 threads, beam 5 / 2 / 1 | 866 / 692 / 709 |
| Speech to text | small int8, 4 threads, beam 1 | 907 |
| Speech to text | small int8_float32, 8 threads, beam 1 | 604 |
| Speech to text | small float32, default threads, beam 5 / 1 | 673 / 466 |
| Speech to text | small float32, 4 / 8 threads, beam 1 | 450 / 438 |
| Speech to text | small float32, 8 threads, beam 1, VAD off | 402 |

In isolation (one thread of calls, no uvicorn) the old translator was already 205 ms; inside the server it took 719 ms median and up to 2940 ms. The difference is the process around it: Whisper (CTranslate2) and torch (transformers) each run their own CPU thread pool in one process, and `torch` defaults to all 8 performance threads, so under any other load the two pools fight. Running translation on CTranslate2 as well, with 4 threads, removed that: this is an explanation that fits the numbers, I did not isolate it further. Decisions: translation CTranslate2 int8, 4 threads (more threads were slower and had worse outliers), beam 2 (beam 1 saves about 55 ms and reproduced the old transformers output on all 10 sentences; beam 2 changed 3 of them to equally good wordings; beam 4 gained nothing; `NLLB_BEAM_SIZE=1` gives the old wording); speech to text float32 on Apple Silicon (CPU int8 has no fast path there, float32 is 2x faster) with greedy decoding; VAD stays on (it is worth about 50 ms and protects against silence). Not adopted: MPS (experimental in CTranslate2, only on Macs, saves about 125 ms), Whisper `base` (worse WER, not needed).

Not measured in this run: the browser path (WebM/Opus decoding in PyAV adds a little, not in WAV clips), 3 to 5 s clips (the clips here are shorter, so STT will take a bit longer for the 3 to 5 s target), Windows and Linux CPUs (there the defaults are `int8` for Whisper and the same CTranslate2 int8 for NLLB, the usual fastest CPU setting in the CTranslate2 docs, but no teammate machine was measured).

**What was not measured:** browser recording and upload, network and WebSocket transfer, text-to-speech, the Gemini summary (no API keys in the run), several simultaneous speakers, and any machine other than the M4 Pro. The end-to-end time a user feels is therefore longer than the numbers above by the browser and network share.

## Discussion

What worked: both Whisper sizes and NLLB-600M ran fully on a laptop CPU, and the whole pipeline answers in about 1.4 s (p50) with `small` on a busy machine, well inside the 3 s target. What failed or is weak: Turkish speech recognition is clearly worse than English (23.3% against 10.5% for `base`, 15.6% against 11.4% for `small`), English-to-Turkish translation scores lower than Turkish-to-English (32.0 against 46.22 BLEU), and many WER errors are digit-versus-word differences, names ("Serenay", "Doruk") and word splits rather than real misrecognitions. Limits: 10 clips per language and 30 sentences are tiny, so one sentence moves a WER by several points, the WER clips are clean machine voices (optimistic, and the 11.4% vs 10.5% English gap between `small` and `base` is within noise), all 10 Turkish clips use the single Turkish macOS voice (Yelda) while the English clips rotate through four voices, so part of the Turkish-English gap may come from that one voice rather than the language, and BLEU on 30 sentences with one reference is not precise.

Open items:

- Human recordings by at least 4 teammates, the team drive upload and a rerun of `python -m eval.run_wer --models base small` (T-26). Until then the WER and latency rows rest on synthetic clips.
- A latency rerun on an idle machine, ideally also on a teammate's laptop (different CPU), to replace the busy-machine numbers (the numbers in the table above this section are from before T-32; see "Latency after T-32" for the current set-up).
- Decide whether numbers in the references are written as digits (see `backend/eval/data/wer/README.md`) before the final WER run.

## Slide

**Title:** How well does it work? WER, BLEU and latency on a laptop

| Metric | Result |
| --- | --- |
| WER, Whisper small, Turkish / English | 15.6% / 11.4% |
| WER, Whisper base, Turkish / English | 23.3% / 10.5% |
| BLEU, NLLB-600M, tr->en / en->tr | 46.22 / 32.0 |
| Latency p50 / p90, Whisper small | 1449 ms / 1648 ms |
| Latency p50 / p90, Whisper base | 732 ms / 812 ms |

- Whisper `small` is the better choice for Turkish (15.6% against 23.3% WER) and still answers in 1449 ms at p50, under the 3000 ms target.
- Translation quality is good for tr->en (BLEU 46.22) and weaker for en->tr (32.0).
- Small test: 20 synthetic clips (one Turkish voice) and 30 sentences, M4 Pro on a busy CPU, no browser, network or text-to-speech; human recordings are still to come.

**Takeaway:** On a laptop CPU the pipeline is fast enough for live subtitles with Whisper `small`, and Turkish speech recognition is the weakest part.

## Audience load test (80 phones, 2026-12-15)

`backend/eval/run_load.py` opens a stage, two speakers (tr and en) and 80 viewer WebSockets (52 tr, 23 en, 5 de, the split of the stage counter example) against a running backend. Viewers join over 5 s, six captions are sent (speakers take turns), then every viewer taps a reaction every second for 10 s (80 per second in total), then one phone sends 40 taps at once. Run: `python -m eval.run_load --url ws://localhost:8000/ws --viewers 80` (exit code 0 = all checks passed). Same Apple M4 Pro machine, client and server on one laptop, so network time is not included.

| Check | Mock models (`MOCK_MODELS=1`) | Real models (Whisper small + NLLB, 4 captions) |
| --- | --- | --- |
| Viewers that missed, doubled or got a wrong-language caption | 0 | 0 |
| Spread between first and last viewer receiving one caption (median / max) | 4.4 ms / 5.2 ms | 1.3 ms / 1.5 ms |
| Send to last viewer (median / max) | 7.8 ms / 8.5 ms | 1804 ms / 1931 ms (the pipeline itself: STT and translation) |
| `audience` messages to the stage while 80 joined over 5 s | 11 broadcasts, smallest gap 499 ms, last says 80 = 52 / 23 / 5 | 11 broadcasts, smallest gap 500 ms, last says 80 |
| Reactions sent / received by the stage | 798 / 798 (79.8 and 78.9 per second) | 400 / 400 (80.0 and 76.8 per second) |
| Reaction batches, gap between them (median / min) | 261 ms / 250 ms | 263 ms / 251 ms |
| One phone sending 40 taps at once | 5 accepted | 5 accepted |
| Errors | 0 | 0 |

Reading: the 80 viewers add a few milliseconds, not seconds: translation runs once per language (two translations per caption here, not 80), and the delivery to 80 sockets is concurrent, so every viewer has the caption within 5 ms of the first one (the target was 1 s). The real-model latency is the model time of one caption and does not depend on the number of viewers. Limit of this test: all clients are on the same machine; over a tunnel to real phones the spread will include each phone's network, which this script cannot measure.
