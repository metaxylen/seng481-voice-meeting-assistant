import { describe, expect, it } from "vitest";
import { summaryLabel } from "@/lib/summaryLabel";

describe("summaryLabel", () => {
  it("returns the basic summary label for extractive", () => {
    expect(summaryLabel("extractive")).toBe("Basic summary (no AI key)");
  });

  it("returns null for gemini", () => {
    expect(summaryLabel("gemini")).toBeNull();
  });
});
