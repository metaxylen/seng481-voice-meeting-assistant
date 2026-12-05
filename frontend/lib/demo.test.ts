import { describe, expect, it } from "vitest";
import { DEMO_SCRIPT } from "@/lib/demo";
import { parseServerMessage } from "@/lib/protocol";

describe("demo script", () => {
  it("only contains messages the real parser accepts", () => {
    for (const step of DEMO_SCRIPT) {
      const msg = step.build(1);
      expect(parseServerMessage(JSON.stringify(msg))?.type).toBe(msg.type);
    }
  });

  it("is ordered in time and shows both kinds of subtitle lines", () => {
    const times = DEMO_SCRIPT.map((s) => s.at);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    const types = DEMO_SCRIPT.map((s) => s.build(1).type);
    expect(types).toContain("transcript");
    expect(types).toContain("translation");
  });
});
