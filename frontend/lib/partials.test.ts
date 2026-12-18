import { describe, expect, it } from "vitest";
import { buildPartialAudioMessage, parseServerMessage } from "@/lib/protocol";
import {
  expirePartials,
  initialRoomState,
  PARTIAL_TTL_MS,
  roomReducer,
  type RoomState,
} from "@/lib/roomState";

const partialMsg = (utterance_id: string, text: string, participant_id = "p_2") => ({
  type: "caption_partial" as const,
  participant_id,
  name: "Doruk",
  language: "en",
  utterance_id,
  text,
});

const translation = (utterance_id: string) => ({
  type: "translation" as const,
  utterance_id,
  speaker_id: "p_2",
  speaker_name: "Doruk",
  source_language: "en",
  target_language: "tr",
  source_text: "Hello there",
  text: "Merhaba",
  translated: true,
  ts: 2,
  timings_ms: { stt: 1, translate: 1, total: 2 },
});

function server(s: RoomState, msg: Extract<Parameters<typeof roomReducer>[1], { type: "server" }>["msg"]) {
  return roomReducer(s, { type: "server", msg });
}

describe("live partial captions", () => {
  it("shows the newest partial of a speaker and keeps one per speaker", () => {
    let s = server(initialRoomState, partialMsg("u1", "hello"));
    s = server(s, partialMsg("u1", "hello there"));
    expect(s.partials).toHaveLength(1);
    expect(s.partials[0]).toMatchObject({ text: "hello there", language: "en", name: "Doruk", own: false });
    s = server(s, partialMsg("u9", "me too", "p_3"));
    expect(s.partials.map((p) => p.participantId)).toEqual(["p_2", "p_3"]);
  });

  it("marks your own partial", () => {
    const joined = server(initialRoomState, {
      type: "joined",
      participant_id: "p_2",
      room_id: "r",
      participants: [],
    });
    expect(server(joined, partialMsg("u1", "hi")).partials[0].own).toBe(true);
  });

  it("replaces the partial with the final caption of the same utterance", () => {
    let s = server(initialRoomState, partialMsg("u1", "hello"));
    s = server(s, translation("u1"));
    expect(s.partials).toEqual([]);
    expect(s.lines.map((l) => l.text)).toEqual(["Merhaba"]);
  });

  it("keeps the partial of a newer utterance when an older final lands", () => {
    let s = server(initialRoomState, partialMsg("u2", "next sentence"));
    s = server(s, translation("u1"));
    expect(s.partials.map((p) => p.utteranceId)).toEqual(["u2"]);
  });

  it("ignores a partial that arrives after its final, and your own transcript clears yours", () => {
    let s = server(initialRoomState, translation("u1"));
    s = server(s, partialMsg("u1", "late"));
    expect(s.partials).toEqual([]);
    s = server(initialRoomState, partialMsg("u5", "mine", "p_1"));
    s = server(s, {
      type: "transcript",
      utterance_id: "u5",
      speaker_id: "p_1",
      speaker_name: "Me",
      language: "tr",
      text: "benim",
      ts: 3,
    });
    expect(s.partials).toEqual([]);
  });

  it("drops stale partials after the time to live", () => {
    const s = server(initialRoomState, partialMsg("u1", "hello"));
    const at = s.partials[0].at;
    expect(expirePartials(s.partials, at + PARTIAL_TTL_MS - 1)).toBe(s.partials);
    expect(expirePartials(s.partials, at + PARTIAL_TTL_MS)).toEqual([]);
    const gone = roomReducer(s, { type: "expirePartials", now: at + PARTIAL_TTL_MS });
    expect(gone.partials).toEqual([]);
    expect(roomReducer(gone, { type: "expirePartials", now: at + 99999 })).toBe(gone);
  });

  it("clears partials when the connection drops or the meeting ends", () => {
    const s = server(initialRoomState, partialMsg("u1", "hello"));
    expect(roomReducer(s, { type: "status", status: "closed" }).partials).toEqual([]);
    expect(server(s, { type: "meeting_ended" }).partials).toEqual([]);
  });
});

describe("partial protocol", () => {
  it("parses caption_partial and rejects wrong field types", () => {
    const ok = parseServerMessage(JSON.stringify(partialMsg("u1", "hi")));
    expect(ok).toMatchObject({ type: "caption_partial", text: "hi" });
    expect(parseServerMessage(JSON.stringify({ ...partialMsg("u1", "hi"), text: 3 }))).toBeNull();
  });

  it("builds partial_audio with the same audio fields as an utterance", () => {
    expect(JSON.parse(buildPartialAudioMessage("u1", "audio/webm", "AAAA", 1200))).toEqual({
      type: "partial_audio",
      utterance_id: "u1",
      mime_type: "audio/webm",
      audio_b64: "AAAA",
      duration_ms: 1200,
    });
  });
});
