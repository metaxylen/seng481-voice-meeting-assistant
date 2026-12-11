import argparse
import csv
from pathlib import Path

from app.config import get_settings
from app.translate import NllbTranslator, Translator
from eval.metrics import compute_bleu_with_signature

EVAL_DIR = Path(__file__).resolve().parent
DEFAULT_DATA_PATH = EVAL_DIR / "data" / "bleu" / "pairs.csv"
DEFAULT_OUTPUT_PATH = EVAL_DIR / "results" / "bleu.csv"


def load_pairs(csv_path: Path) -> list[tuple[str, str]]:
    pairs: list[tuple[str, str]] = []
    with csv_path.open("r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            tr_text = (row.get("tr") or "").strip()
            en_text = (row.get("en") or "").strip()
            if tr_text and en_text:
                pairs.append((tr_text, en_text))
    return pairs


def evaluate_bleu(
    translator: Translator,
    pairs: list[tuple[str, str]],
) -> list[dict[str, object]]:
    tr_sentences = [tr for tr, _ in pairs]
    en_sentences = [en for _, en in pairs]

    tr_to_en_hyps = [translator.translate(text, "tr", "en") for text in tr_sentences]
    en_to_tr_hyps = [translator.translate(text, "en", "tr") for text in en_sentences]

    tr_en_bleu, signature = compute_bleu_with_signature(en_sentences, tr_to_en_hyps)
    en_tr_bleu, _ = compute_bleu_with_signature(tr_sentences, en_to_tr_hyps)

    return [
        {
            "direction": "tr->en",
            "n_sentences": len(pairs),
            "bleu": round(tr_en_bleu, 2),
            "sacrebleu_signature": signature,
        },
        {
            "direction": "en->tr",
            "n_sentences": len(pairs),
            "bleu": round(en_tr_bleu, 2),
            "sacrebleu_signature": signature,
        },
    ]


def write_results(rows: list[dict[str, object]], output_path: Path) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    fieldnames = ["direction", "n_sentences", "bleu", "sacrebleu_signature"]
    with output_path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)


def print_markdown_table(rows: list[dict[str, object]]) -> None:
    print("| direction | n_sentences | bleu | sacrebleu_signature |")
    print("| --- | --- | --- | --- |")
    for row in rows:
        print(
            f"| {row['direction']} | {row['n_sentences']} | "
            f"{row['bleu']} | {row['sacrebleu_signature']} |"
        )


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate NLLB translation with BLEU.")
    parser.add_argument("--data", type=Path, default=DEFAULT_DATA_PATH)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT_PATH)
    args = parser.parse_args()

    settings = get_settings()
    translator = NllbTranslator(settings.nllb_model, settings.nllb_device)
    pairs = load_pairs(args.data)
    rows = evaluate_bleu(translator, pairs)
    write_results(rows, args.output)
    print_markdown_table(rows)


if __name__ == "__main__":
    main()
