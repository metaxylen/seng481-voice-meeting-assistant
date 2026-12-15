import { describe, expect, it } from "vitest";
import { initialRoomState, roomReducer } from "@/lib/roomState";

describe("roomReducer", () => {
  it("turns transcript into an own line and translation into another line", () => {
    let s = roomReducer(initialRoomState, {
      type: "server",
      msg: {
        type: "transcript",
        utterance_id: "u1",
        speaker_id: "p_1",
        speaker_name: "Serenay",
        language: "tr",
        text: "Merhaba",
        ts: 1,
      },
    });
    s = roomReducer(s, {
      type: "server",
      msg: {
        type: "translation",
        utterance_id: "u2",
        speaker_id: "p_2",
        speaker_name: "Doruk",
        source_language: "en",
        target_language: "tr",
        source_text: "Hi",
        text: "Selam",
        translated: true,
        ts: 2,
        timings_ms: { stt: 1, translate: 1, total: 2 },
      },
    });
    expect(s.lines.map((l) => l.own)).toEqual([true, false]);
    expect(s.lines[1].sourceText).toBe("Hi");
  });

  it("keeps the backend timings on a heard line, and none on your own line", () => {
    let s = roomReducer(initialRoomState, {
      type: "server",
      msg: {
        type: "transcript",
        utterance_id: "u1",
        speaker_id: "p_1",
        speaker_name: "Serenay",
        language: "tr",
        text: "Merhaba",
        ts: 1,
      },
    });
    s = roomReducer(s, {
      type: "server",
      msg: {
        type: "translation",
        utterance_id: "u2",
        speaker_id: "p_2",
        speaker_name: "Doruk",
        source_language: "en",
        target_language: "tr",
        source_text: "Hi",
        text: "Selam",
        translated: true,
        ts: 2,
        timings_ms: { stt: 900, translate: 400, total: 1400 },
      },
    });
    expect(s.lines[0].timings).toBeUndefined();
    expect(s.lines[1].timings).toEqual({ stt: 900, translate: 400, total: 1400 });
  });

  it("stores the error and clears it", () => {
    let s = roomReducer(initialRoomState, {
      type: "server",
      msg: { type: "error", code: "no_speech", message: "x", utterance_id: null },
    });
    expect(s.error?.code).toBe("no_speech");
    s = roomReducer(s, { type: "clearError" });
    expect(s.error).toBeNull();
  });

  it("turns a localError action into an ErrorMessage-shaped error", () => {
    const s = roomReducer(initialRoomState, {
      type: "localError",
      code: "not_sent",
      message: "Not sent: the connection is down. Reconnect and try again.",
    });
    expect(s.error).toEqual({
      type: "error",
      code: "not_sent",
      message: "Not sent: the connection is down. Reconnect and try again.",
      utterance_id: null,
    });
  });

  it("marks the meeting ended", () => {
    const s = roomReducer(initialRoomState, {
      type: "server",
      msg: { type: "meeting_ended" },
    });
    expect(s.ended).toBe(true);
  });
});
