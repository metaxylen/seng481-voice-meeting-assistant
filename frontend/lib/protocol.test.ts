import { describe, expect, it } from "vitest";
import {
  buildChatMessage,
  buildCameraMessage,
  buildEndMeetingMessage,
  buildJoinMessage,
  buildLeaveMessage,
  buildReactMessage,
  buildTtsMessage,
  buildRtcMessage,
  buildTestUtteranceMessage,
  buildUtteranceMessage,
  parseServerMessage,
} from "@/lib/protocol";

const translation = {
  type: "translation",
  utterance_id: "6f1c0a52-8d3e-4a8b-9c0e-2b7d4f1e9a11",
  speaker_id: "p_1",
  speaker_name: "Serenay",
  source_language: "tr",
  target_language: "en",
  source_text: "Merhaba, toplantıyı başlatalım.",
  text: "Hello, let's start the meeting.",
  translated: true,
  ts: 1765000000.5,
  timings_ms: { stt: 1100, translate: 450, total: 1700 },
};

describe("parseServerMessage", () => {
  it("returns null for invalid json", () => {
    expect(parseServerMessage("{not json")).toBeNull();
    expect(parseServerMessage("42")).toBeNull();
  });

  it("returns null for unknown type", () => {
    expect(parseServerMessage(JSON.stringify({ type: "nope" }))).toBeNull();
    expect(parseServerMessage(JSON.stringify({ text: "no type" }))).toBeNull();
  });

  it("parses a translation message with timings_ms", () => {
    const msg = parseServerMessage(JSON.stringify(translation));
    expect(msg?.type).toBe("translation");
    if (msg?.type === "translation") {
      expect(typeof msg.timings_ms.total).toBe("number");
    }
  });
});

describe("parseServerMessage field validation", () => {
  const parse = (o: unknown) => parseServerMessage(JSON.stringify(o));
  const participant = { participant_id: "p_1", name: "Serenay", language: "tr" };

  it("returns null when the participants array is missing or wrong", () => {
    expect(parse({ type: "participants" })).toBeNull();
    expect(parse({ type: "participants", participants: "x" })).toBeNull();
    expect(parse({ type: "participants", participants: [{ name: "x" }] })).toBeNull();
    expect(parse({ type: "joined", participant_id: "p_1", room_id: "r" })).toBeNull();
  });

  it("returns null for translation with wrong field types", () => {
    expect(parse({ ...translation, translated: "yes" })).toBeNull();
    expect(parse({ ...translation, text: undefined })).toBeNull();
    expect(parse({ ...translation, ts: "now" })).toBeNull();
  });

  it("returns null for summary without an action_items array and error without code", () => {
    expect(parse({ type: "summary", language: "en", text: "t", backend: "gemini" })).toBeNull();
    expect(parse({ type: "error", message: "m", utterance_id: null })).toBeNull();
  });

  it("still parses valid participants, joined, error, summary and meeting_ended", () => {
    expect(parse({ type: "participants", participants: [participant] })?.type).toBe("participants");
    expect(parse({ type: "participants", participants: [] })?.type).toBe("participants");
    expect(
      parse({ type: "joined", participant_id: "p_1", room_id: "r", participants: [participant] })?.type,
    ).toBe("joined");
    expect(parse({ type: "error", code: "no_speech", message: "m", utterance_id: null })?.type).toBe("error");
    expect(
      parse({ type: "summary", language: "en", text: "t", action_items: ["a"], backend: "extractive" })?.type,
    ).toBe("summary");
    expect(parse({ type: "meeting_ended" })?.type).toBe("meeting_ended");
  });
});

describe("message builders", () => {
  it("buildJoinMessage produces the design shape", () => {
    expect(JSON.parse(buildJoinMessage("demo", "Serenay", "tr", false))).toEqual({
      type: "join",
      room_id: "demo",
      name: "Serenay",
      language: "tr",
      tts: false,
    });
  });

  it("buildUtteranceMessage produces the design shape", () => {
    const obj = JSON.parse(buildUtteranceMessage("u1", "audio/webm", "aGk=", 1200));
    expect(Object.keys(obj).sort()).toEqual(
      ["audio_b64", "duration_ms", "mime_type", "type", "utterance_id"].sort(),
    );
    expect(obj.type).toBe("utterance");
  });

  it("builds end_meeting and leave", () => {
    expect(JSON.parse(buildEndMeetingMessage())).toEqual({ type: "end_meeting" });
    expect(JSON.parse(buildLeaveMessage())).toEqual({ type: "leave" });
  });
});

describe("audience and reaction messages", () => {
  it("parses audience counts", () => {
    const msg = parseServerMessage(
      JSON.stringify({ type: "audience", total: 80, by_language: { tr: 52, en: 23, de: 5 } }),
    );
    expect(msg).toMatchObject({ type: "audience", total: 80 });
  });

  it("rejects an audience message with a bad count map", () => {
    expect(parseServerMessage('{"type":"audience","total":1,"by_language":{"tr":"x"}}')).toBeNull();
    expect(parseServerMessage('{"type":"audience","total":1,"by_language":[1]}')).toBeNull();
    expect(parseServerMessage('{"type":"audience","by_language":{}}')).toBeNull();
  });

  it("parses reaction batches", () => {
    expect(parseServerMessage('{"type":"reaction","counts":{"🔥":4,"👏":1}}')).toMatchObject({
      type: "reaction",
      counts: { "🔥": 4, "👏": 1 },
    });
    expect(parseServerMessage('{"type":"reaction"}')).toBeNull();
  });

  it("builds viewer and stage joins, and leaves the speaker join unchanged", () => {
    expect(JSON.parse(buildJoinMessage("hall", "Guest", "de", false, "viewer"))).toMatchObject({
      viewer: true,
    });
    const stage = JSON.parse(buildJoinMessage("hall", "Stage", "tr", false, "stage"));
    expect(stage.stage).toBe(true);
    expect("viewer" in JSON.parse(buildJoinMessage("hall", "Ayse", "tr", false))).toBe(false);
  });

  it("builds a react message", () => {
    expect(JSON.parse(buildReactMessage("🔥"))).toEqual({ type: "react", emoji: "🔥" });
  });
});

describe("test_result and test_utterance", () => {
  const result = {
    type: "test_result",
    utterance_id: "t1",
    language: "tr",
    text: "Merhaba",
    translations: { en: "Hello" },
    timings_ms: { stt: 900, translate: 300, total: 1200 },
  };

  it("parses a test_result", () => {
    const msg = parseServerMessage(JSON.stringify(result));
    expect(msg?.type).toBe("test_result");
  });

  it("rejects a test_result with a non-string translation or missing timings", () => {
    expect(
      parseServerMessage(JSON.stringify({ ...result, translations: { en: 3 } })),
    ).toBeNull();
    expect(parseServerMessage(JSON.stringify({ ...result, translations: ["en"] }))).toBeNull();
    expect(parseServerMessage(JSON.stringify({ ...result, timings_ms: { stt: 1 } }))).toBeNull();
  });

  it("builds a test_utterance with the same audio fields as an utterance", () => {
    const msg = JSON.parse(buildTestUtteranceMessage("t1", "audio/webm", "AAAA", 900, "tr", ["en"]));
    expect(msg).toEqual({
      type: "test_utterance",
      utterance_id: "t1",
      mime_type: "audio/webm",
      audio_b64: "AAAA",
      duration_ms: 900,
      language: "tr",
      target_languages: ["en"],
    });
  });
});

describe("camera and WebRTC signaling messages (T-49)", () => {
  const parse = (value: unknown) => parseServerMessage(JSON.stringify(value));
  const candidate = { candidate: "candidate:1 1 udp 1 10.0.0.2 5000 typ host", sdpMid: "0", sdpMLineIndex: 0 };

  it("accepts valid camera, rtc_offer, rtc_answer, rtc_ice and rtc_close", () => {
    const valid = [
      { type: "camera", participant_id: "p_2", on: true },
      { type: "camera", participant_id: "p_2", on: false },
      { type: "rtc_offer", from: "p_1", sdp: "v=0" },
      { type: "rtc_answer", from: "p_1", sdp: "v=0" },
      { type: "rtc_ice", from: "p_1", candidate },
      { type: "rtc_close", participant_id: "p_3" },
    ];
    for (const message of valid) expect(parse(message), message.type).toEqual(message);
  });

  it("rejects each when a field is missing or has the wrong type", () => {
    const invalid = [
      { type: "camera", participant_id: "p_2", on: "true" },
      { type: "camera", participant_id: "p_2" },
      { type: "camera", on: true },
      { type: "rtc_offer", from: 3, sdp: "v=0" },
      { type: "rtc_offer", sdp: "v=0" },
      { type: "rtc_answer", from: "p_1" },
      { type: "rtc_answer", from: "p_1", sdp: 5 },
      { type: "rtc_ice", from: "p_1", candidate: "x" },
      { type: "rtc_ice", from: "p_1", candidate: [candidate] },
      { type: "rtc_ice", from: "p_1", candidate: null },
      { type: "rtc_ice", candidate },
      { type: "rtc_close" },
      { type: "rtc_close", participant_id: 1 },
    ];
    for (const message of invalid) expect(parse(message), JSON.stringify(message)).toBeNull();
  });

  it("builds exactly the wire JSON", () => {
    expect(JSON.parse(buildCameraMessage(true))).toEqual({ type: "camera", on: true });
    expect(buildCameraMessage(false)).toBe('{"type":"camera","on":false}');
    expect(buildRtcMessage({ type: "rtc_offer", to: "p_2", sdp: "v=0" })).toBe(
      '{"type":"rtc_offer","to":"p_2","sdp":"v=0"}',
    );
    expect(buildRtcMessage({ type: "rtc_answer", to: "p_1", sdp: "a" })).toBe(
      '{"type":"rtc_answer","to":"p_1","sdp":"a"}',
    );
    expect(JSON.parse(buildRtcMessage({ type: "rtc_ice", to: "p_4", candidate }))).toEqual({
      type: "rtc_ice",
      to: "p_4",
      candidate,
    });
  });
});

describe("buildTtsMessage", () => {
  it("is the tts message the server expects", () => {
    expect(JSON.parse(buildTtsMessage(true))).toEqual({ type: "tts", on: true });
  });
});

describe("chat messages (T-60)", () => {
  const chat = {
    type: "chat",
    id: "c_1",
    participant_id: "p_1",
    name: "Ayse",
    source_language: "tr",
    original: "Merhaba",
    text: "Hello",
    target_language: "en",
    translated: true,
    ts: 1700000000,
  };

  it("parses a chat message", () => {
    expect(parseServerMessage(JSON.stringify(chat))).toEqual(chat);
  });

  it("rejects a chat message with a missing or wrong field", () => {
    expect(parseServerMessage(JSON.stringify({ ...chat, text: 5 }))).toBeNull();
    expect(parseServerMessage(JSON.stringify({ ...chat, translated: "yes" }))).toBeNull();
    expect(parseServerMessage(JSON.stringify({ ...chat, original: undefined }))).toBeNull();
  });

  it("builds the client chat message", () => {
    expect(JSON.parse(buildChatMessage("  hi  "))).toEqual({ type: "chat", text: "hi" });
  });
});
