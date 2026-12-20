import { describe, expect, it } from "vitest";
import { joinedText, nextJoinTimes, peopleRows } from "@/lib/peoplePanel";
import type { ParticipantInfo } from "@/lib/protocol";

const P = (id: string, name: string, language = "en"): ParticipantInfo => ({ participant_id: id, name, language });
const room = [P("p_1", "Serenay", "tr"), P("p_2", "Mark"), P("p_3", "Lena", "de"), P("p_4", "Bob")];
const base = {
  participants: room,
  selfId: "p_3",
  speakingIds: new Set<string>(),
  camerasOn: [] as string[],
  mics: {} as Record<string, boolean>,
  joinTimes: new Map<string, number | null>(),
  now: 1_000_000,
};

describe("peopleRows", () => {
  it("you_are_first_then_speaking_then_join_order", () => {
    const rows = peopleRows({ ...base, speakingIds: new Set(["p_4"]) });
    expect(rows.map((r) => r.id)).toEqual(["p_3", "p_4", "p_1", "p_2"]);
    expect(rows[0].you).toBe(true);
    expect(rows[0].name).toBe("Lena");
    expect(rows.filter((r) => r.you)).toHaveLength(1);
    expect(rows[1].speaking).toBe(true);
    // Two people talking keep the server's join order between them.
    const two = peopleRows({ ...base, speakingIds: new Set(["p_4", "p_2"]) });
    expect(two.map((r) => r.id)).toEqual(["p_3", "p_2", "p_4", "p_1"]);
  });

  it("language_label_per_person", () => {
    const rows = peopleRows(base);
    const byId = Object.fromEntries(rows.map((r) => [r.id, r.language]));
    expect(byId).toEqual({ p_1: "Türkçe", p_2: "English", p_3: "Deutsch", p_4: "English" });
  });

  it("camera_state_from_ids", () => {
    const rows = peopleRows({ ...base, camerasOn: ["p_1", "p_3"] });
    const cams = Object.fromEntries(rows.map((r) => [r.id, r.camera]));
    expect(cams).toEqual({ p_1: true, p_2: false, p_3: true, p_4: false });
  });

  it("empty_room_shows_only_you", () => {
    const rows = peopleRows({ ...base, participants: [P("p_3", "Lena", "de")] });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: "p_3", you: true, name: "Lena" });
  });

  it("mic state comes from the reported mics, and talking counts as speaking", () => {
    const rows = peopleRows({ ...base, mics: { p_1: false, p_2: true }, speakingIds: new Set(["p_4"]) });
    const mic = Object.fromEntries(rows.map((r) => [r.id, r.mic]));
    expect(mic).toEqual({ p_1: "off", p_2: "listening", p_3: null, p_4: "speaking" });
  });
});

describe("joinedText and nextJoinTimes", () => {
  it("joined_text_minutes_and_just_now", () => {
    const now = 10 * 60_000;
    expect(joinedText(now - 5_000, now)).toBe("Joined just now");
    expect(joinedText(now - 59_000, now)).toBe("Joined just now");
    expect(joinedText(now - 60_000, now)).toBe("Joined 1 min ago");
    expect(joinedText(now - 3 * 60_000 - 30_000, now)).toBe("Joined 3 min ago");
    expect(joinedText(now - 75 * 60_000, now + 0)).toBe("Joined 1 h 15 min ago");
    expect(joinedText(now - 120 * 60_000, now)).toBe("Joined 2 h ago");
    expect(joinedText(null, now)).toBe("Here before you");
    expect(joinedText(now + 5_000, now)).toBe("Joined just now"); // a clock that moved back
  });

  it("marks people already here as before you, stamps newcomers, forgets leavers", () => {
    const first = nextJoinTimes(new Map(), ["p_1", "p_2", "p_3"], "p_3", 100);
    expect([...first]).toEqual([
      ["p_1", null],
      ["p_2", null],
      ["p_3", 100],
    ]);
    const second = nextJoinTimes(first, ["p_1", "p_3", "p_4"], "p_3", 500);
    expect([...second]).toEqual([
      ["p_1", null],
      ["p_3", 100],
      ["p_4", 500],
    ]);
    // Nothing changed: the same map comes back (no re-render).
    expect(nextJoinTimes(second, ["p_1", "p_3", "p_4"], "p_3", 900)).toBe(second);
  });
});
