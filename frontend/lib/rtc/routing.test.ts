import { describe, expect, it } from "vitest";
import type { ServerMessage } from "@/lib/protocol";
import { routeServerMessage } from "@/lib/rtc/routing";

describe("routeServerMessage", () => {
  it("turns rtc_offer, rtc_answer, rtc_ice and rtc_close into an event only", () => {
    const candidate = { candidate: "c", sdpMid: "0" };
    const cases: [ServerMessage, unknown][] = [
      [{ type: "rtc_offer", from: "p_1", sdp: "o" }, { type: "rtc_offer", from: "p_1", sdp: "o" }],
      [{ type: "rtc_answer", from: "p_1", sdp: "a" }, { type: "rtc_answer", from: "p_1", sdp: "a" }],
      [{ type: "rtc_ice", from: "p_1", candidate }, { type: "rtc_ice", from: "p_1", candidate }],
      [{ type: "rtc_close", participant_id: "p_1" }, { type: "rtc_close", participant_id: "p_1" }],
    ];
    for (const [msg, event] of cases) expect(routeServerMessage(msg)).toEqual({ event });
  });

  it("keeps camera as state only", () => {
    const msg: ServerMessage = { type: "camera", participant_id: "p_2", on: true };
    expect(routeServerMessage(msg)).toEqual({ state: msg });
  });

  it("turns error camera_limit into the camera_limit event and no state", () => {
    const routed = routeServerMessage({ type: "error", code: "camera_limit", message: "full", utterance_id: null });
    expect(routed).toEqual({ event: { type: "camera_limit" } });
  });

  it("passes any other error to state unchanged", () => {
    const msg: ServerMessage = { type: "error", code: "bad_message", message: "x", utterance_id: null };
    expect(routeServerMessage(msg).state).toBe(msg);
    expect(routeServerMessage(msg).event).toBeUndefined();
  });

  it("passes unrelated messages to state untouched", () => {
    const msgs: ServerMessage[] = [
      { type: "speaking", participant_id: "p_1", name: "A", active: true },
      { type: "participants", participants: [] },
      {
        type: "translation",
        utterance_id: "u",
        speaker_id: "p_1",
        speaker_name: "A",
        source_language: "tr",
        target_language: "en",
        source_text: "Merhaba",
        text: "Hello",
        translated: true,
        ts: 1,
        timings_ms: { stt: 1, translate: 1, total: 2 },
      },
    ];
    for (const msg of msgs) expect(routeServerMessage(msg)).toEqual({ state: msg });
    for (const msg of msgs) expect(routeServerMessage(msg).state).toBe(msg);
  });
});
