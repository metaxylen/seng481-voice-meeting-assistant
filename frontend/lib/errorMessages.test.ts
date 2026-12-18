import { describe, expect, it } from "vitest";
import { friendlyError, isJoinErrorCode, offlineCopy, recorderMessage } from "@/lib/errorMessages";

// Copied from DESIGN.md section 6, the `error` codes table.
const PROTOCOL_CODES = [
  "bad_message",
  "not_joined",
  "invalid_room_id",
  "invalid_name",
  "name_taken",
  "unsupported_language",
  "room_full",
  "audio_too_large",
  "audio_empty",
  "no_speech",
  "stt_failed",
  "translation_failed",
  "meeting_ended",
  "summary_failed",
  "test_busy",
  "test_limit",
  "test_after_join",
];

const FALLBACK = "Something went wrong.";

describe("friendlyError", () => {
  it("covers every protocol error code", () => {
    expect(PROTOCOL_CODES).toHaveLength(17);
    for (const code of PROTOCOL_CODES) {
      const text = friendlyError(code);
      expect(text.trim(), code).not.toBe("");
      expect(text, code).not.toBe(FALLBACK);
    }
  });

  it("tells the user a name can fail for control characters, not only for its length", () => {
    expect(friendlyError("invalid_name")).toMatch(/control characters/);
    expect(friendlyError("invalid_name")).toMatch(/1 to 30/);
  });

  it("falls back for unknown codes", () => {
    expect(friendlyError("no_such_code")).toBe(FALLBACK);
    expect(friendlyError("")).toBe(FALLBACK);
  });
});

describe("recorderMessage", () => {
  it("explains denied permission", () => {
    expect(recorderMessage("denied")).toContain("Microphone blocked");
  });

  it("returns null when idle", () => {
    expect(recorderMessage("idle")).toBeNull();
    expect(recorderMessage("recording")).toBeNull();
    expect(recorderMessage("unsupported")).toContain("cannot record audio");
  });
});

describe("isJoinErrorCode", () => {
  it("recognises the six join codes", () => {
    for (const code of [
      "name_taken",
      "room_full",
      "unsupported_language",
      "invalid_room_id",
      "invalid_name",
      "meeting_ended",
    ]) {
      expect(isJoinErrorCode(code), code).toBe(true);
    }
    expect(isJoinErrorCode("no_speech")).toBe(false);
  });
});

describe("offlineCopy", () => {
  it("says the generic offline sentence when the socket closed with no error", () => {
    const copy = offlineCopy(null, true);
    expect(copy.title).toBe("You are offline.");
    expect(copy.body).toContain("cannot be reached");
  });

  it("shows the server's reason when a join was rejected and the socket closed", () => {
    const copy = offlineCopy({ code: "room_full_viewers" }, false);
    expect(copy.title).toBe("Could not join.");
    expect(copy.body).toBe(friendlyError("room_full_viewers"));
  });

  it("keeps the offline title but still explains a rejection after the user had joined", () => {
    const copy = offlineCopy({ code: "not_joined" }, true);
    expect(copy.title).toBe("You are offline.");
    expect(copy.body).toBe(friendlyError("not_joined"));
  });

  it("ignores a passing error: it says nothing about why the socket closed", () => {
    expect(offlineCopy({ code: "no_speech" }, true)).toEqual(offlineCopy(null, true));
  });
});
