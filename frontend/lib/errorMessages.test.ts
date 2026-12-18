import { describe, expect, it } from "vitest";
import { friendlyError, isJoinErrorCode, recorderMessage } from "@/lib/errorMessages";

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
  "camera_limit",
  "chat_limit",
];

const FALLBACK = "Something went wrong.";

describe("friendlyError", () => {
  it("covers every protocol error code", () => {
    expect(PROTOCOL_CODES).toHaveLength(19);
    for (const code of PROTOCOL_CODES) {
      const text = friendlyError(code);
      expect(text.trim(), code).not.toBe("");
      expect(text, code).not.toBe(FALLBACK);
    }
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

describe("camera_limit (T-49)", () => {
  it("says the room is at its camera limit and what to do", () => {
    expect(friendlyError("camera_limit")).toBe(
      "The room already has 4 cameras on. Ask someone to turn theirs off first.",
    );
  });
});
