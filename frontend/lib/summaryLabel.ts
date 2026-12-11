import type { SummaryMessage } from "@/lib/protocol";

/** Small label shown next to the summary when no AI key produced it; null when nothing needs saying. */
export function summaryLabel(backend: SummaryMessage["backend"]): string | null {
  return backend === "extractive" ? "Basic summary (no AI key)" : null;
}
