import { describe, expect, it } from "vitest";
import { blobToBase64, pickMimeType } from "@/lib/audio";

describe("pickMimeType", () => {
  it("prefers webm opus when supported", () => {
    expect(pickMimeType(() => true)).toBe("audio/webm;codecs=opus");
  });

  it("falls back to mp4 when webm is not supported", () => {
    expect(pickMimeType((t) => t === "audio/mp4")).toBe("audio/mp4");
  });

  it("returns null when nothing is supported", () => {
    expect(pickMimeType(() => false)).toBeNull();
  });
});

describe("blobToBase64", () => {
  it("returns payload without data prefix", async () => {
    expect(await blobToBase64(new Blob(["hi"]))).toBe("aGk=");
  });
});
