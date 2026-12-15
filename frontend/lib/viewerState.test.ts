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
