import { describe, expect, it } from "vitest";
import {
  buildEndMeetingMessage,
  buildJoinMessage,
  buildLeaveMessage,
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
