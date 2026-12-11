import math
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


def _nearest_rank(sorted_values: list[int], percent: int) -> float:
    rank = max(1, math.ceil(percent / 100 * len(sorted_values)))
    return float(sorted_values[rank - 1])


def summarize_latencies(values_ms: list[int]) -> dict[str, float]:
    """Count, mean, p50, p90 and max of latencies in ms (percentiles by nearest rank)."""
    if not values_ms:
        return {"n": 0.0, "mean": 0.0, "p50": 0.0, "p90": 0.0, "max": 0.0}
    ordered = sorted(values_ms)
    return {
        "n": float(len(ordered)),
        "mean": sum(ordered) / len(ordered),
        "p50": _nearest_rank(ordered, 50),
        "p90": _nearest_rank(ordered, 90),
        "max": float(ordered[-1]),
    }
