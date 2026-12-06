import { describe, expect, it } from "vitest";
import { buildTranscriptUrl } from "@/lib/transcriptUrl";

describe("buildTranscriptUrl", () => {
  it("builds the transcript url", () => {
    expect(buildTranscriptUrl("http://localhost:8000", "demo", "tr")).toBe(
      "http://localhost:8000/rooms/demo/transcript?lang=tr",
    );
  });

  it("encodes unusual characters", () => {
    expect(buildTranscriptUrl("http://localhost:8000", "a b", "tr")).toContain("/rooms/a%20b/");
  });
});
