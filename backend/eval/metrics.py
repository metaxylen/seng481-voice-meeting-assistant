"""Evaluation metrics for speech-to-text (WER) and translation."""

from __future__ import annotations

import re

from jiwer import wer


def normalize_text(text: str) -> str:
    """Normalize text for WER comparison, preserving Turkish İ/I distinction."""
    mapped = text.replace("İ", "i").replace("I", "ı")
    lowered = mapped.lower()
    no_punct = re.sub(r"[^\w\s]", "", lowered)
    return re.sub(r"\s+", " ", no_punct).strip()


def compute_wer(references: list[str], hypotheses: list[str]) -> float:
    """Compute word error rate after normalizing references and hypotheses."""
    norm_refs = [normalize_text(r) for r in references]
    norm_hyps = [normalize_text(h) for h in hypotheses]
    return float(wer(norm_refs, norm_hyps))
