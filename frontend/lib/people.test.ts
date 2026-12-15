import { describe, expect, it } from "vitest";
import { pickVisiblePeople } from "@/lib/people";

const room = Array.from({ length: 10 }, (_, i) => ({
  participant_id: `p_${i + 1}`,
  name: `Person ${i + 1}`,
  language: "en",
}));

describe("pickVisiblePeople", () => {
  it("shows everyone when the row is big enough", () => {
    const { shown, hidden } = pickVisiblePeople(room.slice(0, 5), new Set(), "p_1", 7);
    expect(shown).toHaveLength(5);
    expect(hidden).toBe(0);
  });

  it("keeps you and the speaker in a full row, in the server's order", () => {
    const { shown, hidden } = pickVisiblePeople(room, new Set(["p_9"]), "p_10", 5);
    const ids = shown.map((p) => p.participant_id);
    expect(ids).toContain("p_9");
    expect(ids).toContain("p_10");
    expect(ids).toEqual([...ids].sort((a, b) => Number(a.slice(2)) - Number(b.slice(2))));
    expect(shown).toHaveLength(5);
    expect(hidden).toBe(5);
  });
});
