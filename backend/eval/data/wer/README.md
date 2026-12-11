# WER test set

`references.csv` lists the clips (`file,language,reference`): 10 Turkish and 10 English meeting
sentences. Audio files are never committed (`.gitignore` skips them); the team shares the real
recordings in the team drive folder and everybody keeps a local copy in this folder.

## Two kinds of clips

- **Synthetic (default on a fresh clone):** run `python -m eval.make_synthetic_wer_set` on a Mac. It
  reads the `reference` column and creates `tr_01.wav` ... `en_10.wav` with the macOS voices
  (`say`). Machine voices are clean and slow, so the WER of this set is optimistic. It only proves
  that the script runs end to end.
- **Human (what the report needs):** teammates record the same sentences and replace the files.

## Recording the human set

1. Split the 20 sentences between at least 4 teammates, so different voices and accents appear.
2. Record each sentence as its own clip with a phone voice recorder or the app's own recording.
   Keep it 3 to 8 seconds, one clip per sentence, no silence at the start.
3. Read the sentence naturally, at normal meeting speed. If you slip or change a word, the
   `reference` must hold what you actually said: edit that row in `references.csv`.
4. Save as WAV, M4A or WebM, named exactly like the row (`tr_03.wav`; with another format change the
   extension in the `file` column to match, e.g. `tr_03.m4a`).
5. Total size stays under 5 MB. Upload the clips to the team drive folder; do not commit them.

Then run `cd backend && python -m eval.run_wer --models base small` and commit the new
`eval/results/wer.csv`.

## Known limitation: spoken numbers

Whisper writes numbers as digits ("15 aralık", "200 words"), while the references spell them out
because that is what was said. `normalize_text` does not convert between the two, so every clip
with a number counts digit-versus-word differences as errors. This raises WER for both models. If the
team wants a cleaner number, write numbers as digits in `references.csv` (the sentences with numbers
are tr_02, tr_05, tr_06, tr_07, tr_08, en_02, en_05, en_06, en_08, en_09) before the final run.
