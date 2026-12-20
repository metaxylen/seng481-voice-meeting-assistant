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

describe("roomReducer cameras (T-49)", () => {
  const people = (...ids: string[]) =>
    ids.map((id) => ({ participant_id: id, name: id.toUpperCase(), language: "en" }));
  const joined = roomReducer(
    roomReducer(initialRoomState, { type: "status", status: "open" }),
    { type: "server", msg: { type: "joined", participant_id: "p_1", room_id: "r", participants: people("p_1", "p_2", "p_3") } },
  );
  const cam = (id: string, on: boolean) => ({ type: "server" as const, msg: { type: "camera" as const, participant_id: id, on } });

  it("adds on, ignores a duplicate on, removes off, and keeps the order", () => {
    let s = roomReducer(joined, cam("p_3", true));
    s = roomReducer(s, cam("p_2", true));
    expect(s.cameras).toEqual(["p_3", "p_2"]);
    const same = roomReducer(s, cam("p_3", true));
    expect(same).toBe(s);
    s = roomReducer(s, cam("p_3", false));
    expect(s.cameras).toEqual(["p_2"]);
    expect(roomReducer(s, cam("p_3", false))).toBe(s);
  });

  it("records your own camera through selfCamera (the server never echoes it)", () => {
    let s = roomReducer(joined, cam("p_2", true));
    s = roomReducer(s, { type: "selfCamera", on: true });
    expect(s.cameras).toEqual(["p_2", "p_1"]);
    s = roomReducer(s, { type: "selfCamera", on: false });
    expect(s.cameras).toEqual(["p_2"]);
    expect(roomReducer(initialRoomState, { type: "selfCamera", on: true })).toBe(initialRoomState);
  });

  it("drops a departed id when participants arrive, but keeps your own", () => {
    let s = roomReducer(joined, cam("p_2", true));
    s = roomReducer(s, cam("p_3", true));
    s = roomReducer(s, { type: "selfCamera", on: true });
    s = roomReducer(s, { type: "server", msg: { type: "participants", participants: people("p_3") } });
    expect(s.cameras).toEqual(["p_3", "p_1"]);
  });

  it("resets on joined, and clears on a closed socket and when the meeting ends", () => {
    const on = roomReducer(joined, cam("p_2", true));
    const again = roomReducer(on, {
      type: "server",
      msg: { type: "joined", participant_id: "p_7", room_id: "r", participants: people("p_2", "p_7") },
    });
    expect(again.cameras).toEqual([]);
    expect(roomReducer(on, { type: "status", status: "closed" }).cameras).toEqual([]);
    expect(roomReducer(on, { type: "server", msg: { type: "meeting_ended" } }).cameras).toEqual([]);
  });

  it("leaves the state object identical for rtc_* and rtc_close", () => {
    const s = roomReducer(joined, cam("p_2", true));
    const events = [
      { type: "rtc_offer" as const, from: "p_2", sdp: "v=0" },
      { type: "rtc_answer" as const, from: "p_2", sdp: "v=0" },
      { type: "rtc_ice" as const, from: "p_2", candidate: { candidate: "c" } },
      { type: "rtc_close" as const, participant_id: "p_2" },
    ];
    for (const msg of events) expect(roomReducer(s, { type: "server", msg })).toBe(s);
  });
});

describe("chat (T-60)", () => {
  const chat = (id: string) => ({
    type: "chat" as const,
    id,
    participant_id: "p_2",
    name: "Bob",
    source_language: "en",
    original: "Hello",
    text: "Merhaba",
    target_language: "tr",
    translated: true,
    ts: 1,
  });
  const joined = {
    type: "joined" as const,
    participant_id: "p_1",
    room_id: "r",
    participants: [],
  };

  it("adds messages once and clears them on a new join", () => {
    let state = roomReducer(initialRoomState, { type: "server", msg: chat("c_1") });
    state = roomReducer(state, { type: "server", msg: chat("c_1") });
    expect(state.chat.map((m) => m.id)).toEqual(["c_1"]);
    state = roomReducer(state, { type: "server", msg: joined });
    expect(state.chat).toEqual([]);
  });

  it("counts chat_limit without the red error banner", () => {
    const limit = { type: "error" as const, code: "chat_limit", message: "slow down", utterance_id: null };
    const state = roomReducer(initialRoomState, { type: "server", msg: limit });
    expect(state.chatLimited).toBe(1);
    expect(state.error).toBeNull();
  });
});
