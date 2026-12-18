import { describe, expect, it } from "vitest";
import { diffParticipants } from "@/lib/participantToasts";

const p = (id: string, name = id) => ({ participant_id: id, name, language: "en" });

describe("diffParticipants", () => {
  it("gives nothing for the first list", () => {
    expect(diffParticipants(null, [p("a"), p("b")], "a")).toEqual([]);
  });
  it("names someone who joined and someone who left", () => {
    expect(diffParticipants([p("a"), p("b", "Lena")], [p("a"), p("c", "Mark")], "a")).toEqual([
      { kind: "joined", name: "Mark" },
      { kind: "left", name: "Lena" },
    ]);
  });
  it("never names yourself", () => {
    expect(diffParticipants([p("b")], [p("a", "Me"), p("b")], "a")).toEqual([]);
    expect(diffParticipants([p("a", "Me"), p("b")], [p("b")], "a")).toEqual([]);
  });
});
