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

  it("adds the subtitle format when one is asked for", () => {
    expect(buildTranscriptUrl("http://localhost:8000", "demo", "en", "srt")).toBe(
      "http://localhost:8000/rooms/demo/transcript?lang=en&format=srt",
    );
    expect(buildTranscriptUrl("http://localhost:8000", "demo", "en", "vtt")).toMatch(/&format=vtt$/);
  });

  it("keeps the plain url for txt", () => {
    expect(buildTranscriptUrl("http://localhost:8000", "demo", "en", "txt")).toBe(
      "http://localhost:8000/rooms/demo/transcript?lang=en",
    );
  });
});
