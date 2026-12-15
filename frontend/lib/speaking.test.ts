import { describe, expect, it, vi } from "vitest";
import { initialRoomState, roomReducer, type RoomState, type SpeakerActivity } from "@/lib/roomState";
import { FINISHING_TIMEOUT_MS, speakingLabel, visibleSpeakers } from "@/lib/speaking";
import { buildSpeakingMessage, parseServerMessage } from "@/lib/protocol";

const ayse = { participant_id: "p_1", name: "Ayse", language: "tr" };
const bob = { participant_id: "p_2", name: "Bob", language: "en" };

function speaking(state: RoomState, id: string, name: string, active: boolean): RoomState {
  return roomReducer(state, {
    type: "server",
    msg: { type: "speaking", participant_id: id, name, active },
  });
}

function joinedState(): RoomState {
  return roomReducer(initialRoomState, {
    type: "server",
    msg: { type: "joined", participant_id: "p_2", room_id: "r", participants: [ayse, bob] },
  });
}

describe("speaking messages", () => {
  it("parses a valid speaking message and rejects a wrong one", () => {
    const raw = JSON.stringify({ type: "speaking", participant_id: "p_1", name: "Ayse", active: true });
    expect(parseServerMessage(raw)?.type).toBe("speaking");
    expect(parseServerMessage(JSON.stringify({ type: "speaking", participant_id: "p_1", name: "Ayse" }))).toBeNull();
  });

  it("builds the client message", () => {
    expect(JSON.parse(buildSpeakingMessage(true))).toEqual({ type: "speaking", active: true });
  });
});

describe("roomReducer speakers", () => {
  it("shows a speaker, then keeps them as finishing until their caption arrives", () => {
    let s = speaking(joinedState(), "p_1", "Ayse", true);
    expect(s.speakers.map((x) => [x.name, x.phase])).toEqual([["Ayse", "speaking"]]);

    s = speaking(s, "p_1", "Ayse", false);
    expect(s.speakers.map((x) => x.phase)).toEqual(["finishing"]);

    s = roomReducer(s, {
      type: "server",
      msg: {
        type: "translation",
        utterance_id: "u1",
        speaker_id: "p_1",
        speaker_name: "Ayse",
        source_language: "tr",
        target_language: "en",
        source_text: "Merhaba",
        text: "Hello",
        translated: true,
        timings_ms: { stt: 1, translate: 1, total: 2 },
        ts: 1,
      },
    });
    expect(s.speakers).toEqual([]);
  });

  it("ignores a stop for someone who was not shown", () => {
    const s = joinedState();
    expect(speaking(s, "p_1", "Ayse", false)).toBe(s);
  });

  it("drops people who left the room", () => {
    let s = speaking(joinedState(), "p_1", "Ayse", true);
    s = roomReducer(s, { type: "server", msg: { type: "participants", participants: [bob] } });
    expect(s.speakers).toEqual([]);
  });

  it("clears everyone when the meeting ends or the connection drops", () => {
    const talking = speaking(joinedState(), "p_1", "Ayse", true);
    expect(roomReducer(talking, { type: "server", msg: { type: "meeting_ended" } }).speakers).toEqual([]);
    expect(roomReducer(talking, { type: "status", status: "closed" }).speakers).toEqual([]);
  });
});

describe("visibleSpeakers", () => {
  const entry = (id: string, phase: SpeakerActivity["phase"], since: number): SpeakerActivity => ({
    participantId: id,
    name: id,
    phase,
    since,
  });

  it("never shows yourself", () => {
    expect(visibleSpeakers([entry("p_2", "speaking", 0)], "p_2", 1)).toEqual([]);
  });

  it("drops a finishing entry whose caption never came", () => {
    const old = entry("p_1", "finishing", 0);
    expect(visibleSpeakers([old], null, FINISHING_TIMEOUT_MS - 1)).toHaveLength(1);
    expect(visibleSpeakers([old], null, FINISHING_TIMEOUT_MS)).toHaveLength(0);
  });

  it("uses the current time from the reducer", () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    const s = speaking(joinedState(), "p_1", "Ayse", true);
    expect(s.speakers[0].since).toBe(10_000);
    vi.useRealTimers();
  });
});

describe("speakingLabel", () => {
  it("names one, two or many speakers", () => {
    expect(speakingLabel([])).toBe("");
    expect(speakingLabel(["Ayse"])).toBe("Ayse is speaking");
    expect(speakingLabel(["Ayse", "Bob"])).toBe("Ayse and Bob are speaking");
    expect(speakingLabel(["Ayse", "Bob", "Cem", "Dee"])).toBe("Ayse, Bob and 2 more are speaking");
  });
});
