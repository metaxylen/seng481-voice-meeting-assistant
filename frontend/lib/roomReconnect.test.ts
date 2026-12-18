import { describe, expect, it } from "vitest";
import {
  isFatalRoomError,
  isStaleNameError,
  reconnectDelayMs,
  shouldAutoReconnect,
} from "@/lib/roomReconnect";

const base = { disposed: false, leaving: false, fatal: false };

describe("room auto-reconnect", () => {
  it("retries after a plain drop", () => {
    expect(shouldAutoReconnect(base)).toBe(true);
  });

  it("does not retry after Leave, cleanup or a refused join", () => {
    expect(shouldAutoReconnect({ ...base, leaving: true })).toBe(false);
    expect(shouldAutoReconnect({ ...base, disposed: true })).toBe(false);
    expect(shouldAutoReconnect({ ...base, fatal: true })).toBe(false);
  });

  it("backs off 1 s, 2 s, 4 s and then stays at 5 s", () => {
    expect([0, 1, 2, 3, 4, 20].map(reconnectDelayMs)).toEqual([1000, 2000, 4000, 5000, 5000, 5000]);
  });

  it("treats refusals as fatal but name_taken as retryable", () => {
    for (const code of ["meeting_ended", "room_full", "invalid_name", "unsupported_language"]) {
      expect(isFatalRoomError(code)).toBe(true);
    }
    expect(isFatalRoomError("name_taken")).toBe(false);
    expect(isFatalRoomError("stt_failed")).toBe(false);
  });

  it("ignores name_taken only while rejoining after a drop", () => {
    expect(isStaleNameError("name_taken", true)).toBe(true);
    expect(isStaleNameError("name_taken", false)).toBe(false);
    expect(isStaleNameError("room_full", true)).toBe(false);
  });
});
