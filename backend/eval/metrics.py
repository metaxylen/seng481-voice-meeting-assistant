import re

import jiwer
from sacrebleu.metrics import BLEU

_TURKISH_CAPITALS = str.maketrans({"İ": "i", "I": "ı"})
_PUNCTUATION = re.compile(r"[^\w\s]")
_WHITESPACE = re.compile(r"\s+")


def normalize_text(text: str) -> str:
    """Prepare text for WER: Turkish-aware lower-casing, no punctuation, single spaces."""
    text = text.translate(_TURKISH_CAPITALS).lower()
    text = _PUNCTUATION.sub("", text)
    return _WHITESPACE.sub(" ", text).strip()


def compute_wer(references: list[str], hypotheses: list[str]) -> float:
    """Corpus word error rate (0.0 is perfect) after normalizing both sides."""
    normalized_refs = [normalize_text(text) for text in references]
    normalized_hyps = [normalize_text(text) for text in hypotheses]
    return float(jiwer.wer(normalized_refs, normalized_hyps))


def compute_bleu(references: list[str], hypotheses: list[str]) -> float:
    return float(BLEU().corpus_score(hypotheses, [references]).score)


def compute_bleu_with_signature(references: list[str], hypotheses: list[str]) -> tuple[float, str]:
    metric = BLEU()
    result = metric.corpus_score(hypotheses, [references])
    return float(result.score), str(metric.get_signature())
