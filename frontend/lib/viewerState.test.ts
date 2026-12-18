import { describe, expect, it } from "vitest";
import type { ServerMessage } from "@/lib/protocol";
import {
  initialViewerState,
  isFatalJoinError,
  reconnectDelayMs,
  viewerReducer,
} from "@/lib/viewerState";

const translation = (target: string, text: string): ServerMessage => ({
  type: "translation",
  utterance_id: "u1",
  speaker_id: "p_1",
  speaker_name: "Serenay",
  source_language: "tr",
  target_language: target,
  source_text: "Merhaba.",
  text,
  translated: target !== "tr",
  ts: 1,
  timings_ms: { stt: 1, translate: 1, total: 2 },
});

describe("viewerReducer", () => {
  it("joins, then keeps the audience counts", () => {
    let s = viewerReducer(initialViewerState, {
      type: "server",
      at: 1,
      msg: { type: "joined", participant_id: "p_9", room_id: "hall", participants: [] },
    });
    expect(s.joined).toBe(true);
    s = viewerReducer(s, {
      type: "server",
      at: 2,
      msg: { type: "audience", total: 3, by_language: { tr: 2, en: 1 } },
    });
    expect(s.audience).toEqual({ total: 3, byLanguage: { tr: 2, en: 1 } });
  });

  it("merges per-language translations into one caption", () => {
    let s = viewerReducer(initialViewerState, { type: "server", at: 1, msg: translation("en", "Hello.") });
    s = viewerReducer(s, { type: "server", at: 2, msg: translation("de", "Hallo.") });
    expect(s.captions).toHaveLength(1);
    expect(s.captions[0].texts).toEqual({ tr: "Merhaba.", en: "Hello.", de: "Hallo." });
  });

  it("marks the meeting ended and keeps the summary", () => {
    let s = viewerReducer(initialViewerState, { type: "server", at: 1, msg: { type: "meeting_ended" } });
    expect(s.ended).toBe(true);
    s = viewerReducer(s, {
      type: "server",
      at: 2,
      msg: { type: "summary", language: "en", text: "Done.", action_items: [], backend: "extractive" },
    });
    expect(s.summary?.text).toBe("Done.");
  });

  it("ignores reactions in the state and resets cleanly", () => {
    const s = viewerReducer(initialViewerState, {
      type: "server",
      at: 1,
      msg: { type: "reaction", counts: { "🔥": 1 } },
    });
    expect(s).toBe(initialViewerState);
    expect(viewerReducer(s, { type: "reset" }).status).toBe("connecting");
  });
});

describe("who is speaking (the stage shows it)", () => {
  const speaking = (active: boolean): ServerMessage => ({
    type: "speaking",
    participant_id: "p_1",
    name: "Serenay",
    active,
  });
  const people = (ids: string[]): ServerMessage => ({
    type: "participants",
    participants: ids.map((id) => ({ participant_id: id, name: id, language: "tr" })),
  });

  it("adds a speaker, then moves it to finishing, then drops it when the caption lands", () => {
    let s = viewerReducer(initialViewerState, { type: "server", at: 1, msg: people(["p_1"]) });
    s = viewerReducer(s, { type: "server", at: 2, msg: speaking(true) });
    expect(s.speakers).toMatchObject([{ participantId: "p_1", name: "Serenay", phase: "speaking" }]);
    s = viewerReducer(s, { type: "server", at: 3, msg: speaking(false) });
    expect(s.speakers).toMatchObject([{ phase: "finishing" }]);
    s = viewerReducer(s, { type: "server", at: 4, msg: translation("en", "Hello.") });
    expect(s.speakers).toEqual([]);
  });

  it("drops a speaker who left and clears everyone when the meeting ends", () => {
    let s = viewerReducer(initialViewerState, { type: "server", at: 1, msg: people(["p_1"]) });
    s = viewerReducer(s, { type: "server", at: 2, msg: speaking(true) });
    expect(viewerReducer(s, { type: "server", at: 3, msg: people([]) }).speakers).toEqual([]);
    expect(viewerReducer(s, { type: "server", at: 3, msg: { type: "meeting_ended" } }).speakers).toEqual([]);
  });

  it("ignores a stop for someone it never saw start", () => {
    const s = viewerReducer(initialViewerState, { type: "server", at: 1, msg: speaking(false) });
    expect(s.speakers).toEqual([]);
  });
});

describe("reconnect helpers", () => {
  it("backs off 1, 2, 4, then 5 seconds", () => {
    expect([0, 1, 2, 3, 9].map(reconnectDelayMs)).toEqual([1000, 2000, 4000, 5000, 5000]);
  });

  it("does not retry joins that can never work", () => {
    expect(isFatalJoinError("meeting_ended")).toBe(true);
    expect(isFatalJoinError("unsupported_language")).toBe(true);
    expect(isFatalJoinError("room_full_viewers")).toBe(true);
    expect(isFatalJoinError("stt_failed")).toBe(false);
  });
});

describe("viewerReducer cameras (T-49)", () => {
  const people = (...ids: string[]) =>
    ids.map((id) => ({ participant_id: id, name: id, language: "en" }));
  const open = viewerReducer(initialViewerState, { type: "status", status: "open" });
  const stage = viewerReducer(open, {
    type: "server",
    msg: { type: "joined", participant_id: "p_9", room_id: "r", participants: people("p_1", "p_2") },
    at: 1,
  });
  const cam = (id: string, on: boolean) => ({
    type: "server" as const,
    msg: { type: "camera" as const, participant_id: id, on },
    at: 2,
  });

  it("stores its own id on joined", () => {
    expect(stage.selfId).toBe("p_9");
    expect(stage.cameras).toEqual([]);
  });

  it("adds on, ignores a duplicate on, removes off, and keeps the order", () => {
    let s = viewerReducer(stage, cam("p_2", true));
    s = viewerReducer(s, cam("p_1", true));
    expect(s.cameras).toEqual(["p_2", "p_1"]);
    expect(viewerReducer(s, cam("p_1", true))).toBe(s);
    expect(viewerReducer(s, cam("p_2", false)).cameras).toEqual(["p_1"]);
  });

  it("prunes an id only when a participants list arrives without it", () => {
    let s = viewerReducer(stage, cam("p_2", true));
    s = viewerReducer(s, cam("p_1", true));
    s = viewerReducer(s, { type: "server", msg: { type: "participants", participants: people("p_1") }, at: 3 });
    expect(s.cameras).toEqual(["p_1"]);
  });

  it("resets on joined and clears on reconnecting, closed and meeting_ended", () => {
    const on = viewerReducer(stage, cam("p_1", true));
    expect(viewerReducer(on, { type: "status", status: "reconnecting" }).cameras).toEqual([]);
    expect(viewerReducer(on, { type: "status", status: "closed" }).cameras).toEqual([]);
    expect(viewerReducer(on, { type: "server", msg: { type: "meeting_ended" }, at: 3 }).cameras).toEqual([]);
    const again = viewerReducer(on, {
      type: "server",
      msg: { type: "joined", participant_id: "p_10", room_id: "r", participants: people("p_1") },
      at: 4,
    });
    expect(again.cameras).toEqual([]);
    expect(again.selfId).toBe("p_10");
  });

  it("leaves the state object identical for rtc_* and rtc_close", () => {
    const s = viewerReducer(stage, cam("p_1", true));
    const events: ServerMessage[] = [
      { type: "rtc_offer", from: "p_1", sdp: "v=0" },
      { type: "rtc_answer", from: "p_1", sdp: "v=0" },
      { type: "rtc_ice", from: "p_1", candidate: { candidate: "c" } },
      { type: "rtc_close", participant_id: "p_1" },
    ];
    for (const msg of events) expect(viewerReducer(s, { type: "server", msg, at: 5 })).toBe(s);
  });

  it("an audience phone that is never sent camera messages records none", () => {
    let phone = viewerReducer(open, {
      type: "server",
      msg: { type: "joined", participant_id: "p_20", room_id: "r", participants: people("p_1") },
      at: 1,
    });
    phone = viewerReducer(phone, { type: "server", msg: { type: "participants", participants: people("p_1", "p_2") }, at: 2 });
    phone = viewerReducer(phone, { type: "server", msg: translation("en", "Hello."), at: 3 });
    expect(phone.cameras).toEqual([]);
  });
});
