from sacrebleu.metrics import BLEU


def compute_bleu(references: list[str], hypotheses: list[str]) -> float:
    return float(BLEU().corpus_score(hypotheses, [references]).score)


def compute_bleu_with_signature(references: list[str], hypotheses: list[str]) -> tuple[float, str]:
    metric = BLEU()
    result = metric.corpus_score(hypotheses, [references])
    return float(result.score), str(metric.get_signature())
