import { describe, expect, it } from "vitest";
import { compareParticipantIds, isPolite, participantNumber } from "@/lib/rtc/participantOrder";

describe("participant order (perfect negotiation roles)", () => {
  it("reads the number after p_", () => {
    expect(participantNumber("p_10")).toBe(10);
    expect(participantNumber("stage")).toBeNull();
    expect(participantNumber("p_x")).toBeNull();
  });

  it("p_2 is polite towards p_10, and p_10 is not polite towards p_2", () => {
    expect(isPolite("p_2", "p_10")).toBe(true);
    expect(isPolite("p_10", "p_2")).toBe(false);
  });

  it("exactly one of two different ids is polite", () => {
    const ids = ["p_1", "p_2", "p_9", "p_10", "p_11", "p_100", "alpha", "beta"];
    for (const a of ids) {
      for (const b of ids) {
        if (a === b) continue;
        expect(Number(isPolite(a, b)) + Number(isPolite(b, a)), `${a} ${b}`).toBe(1);
      }
    }
  });

  it("falls back to string order when an id has no number", () => {
    expect(compareParticipantIds("alpha", "beta")).toBeLessThan(0);
    expect(isPolite("alpha", "beta")).toBe(true);
    expect(isPolite("p_5", "zeta")).toBe(true); // "p_5" < "zeta" as text
  });

  it("equal ids are not polite", () => {
    expect(isPolite("p_3", "p_3")).toBe(false);
    expect(compareParticipantIds("p_3", "p_3")).toBe(0);
  });
});
