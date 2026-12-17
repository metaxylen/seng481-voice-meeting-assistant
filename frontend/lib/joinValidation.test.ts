import { describe, expect, it } from "vitest";
import { validateJoinInput, withoutFieldError } from "@/lib/joinValidation";

describe("validateJoinInput", () => {
  it("accepts a valid room and name", () => {
    expect(validateJoinInput("demo", "Serenay")).toEqual({});
    expect(validateJoinInput("team_25-a", "  Doruk  ")).toEqual({});
  });

  it("rejects a room id with spaces", () => {
    const errors = validateJoinInput("my room", "Serenay");
    expect(errors.roomId).toBeTruthy();
    expect(errors.name).toBeUndefined();
  });

  it("rejects an empty name after trim", () => {
    expect(validateJoinInput("demo", "   ").name).toBeTruthy();
  });

  it("rejects a name longer than 30 characters", () => {
    expect(validateJoinInput("demo", "x".repeat(31)).name).toBeTruthy();
    expect(validateJoinInput("demo", "x".repeat(30)).name).toBeUndefined();
  });

  it("rejects control characters, line separators and bidi overrides in the name", () => {
    for (const name of ["Ann\nBob", "Ann\tBob", "Ann\u0000", "Ann\u2028Bob", "A\u202EB", "A\u2066B"]) {
      expect(validateJoinInput("demo", name).name, JSON.stringify(name)).toMatch(/control/);
    }
  });

  it("accepts names with ZWJ, ZWNJ, no-break space and RLM", () => {
    for (const name of ["\u{1F468}\u200D\u{1F469}", "\u0645\u06CC\u200C\u062E", "Ann\u00A0Lee", "\u05D3\u200F"]) {
      expect(validateJoinInput("demo", name).name, JSON.stringify(name)).toBeUndefined();
    }
  });
});

describe("withoutFieldError", () => {
  it("drops only the named field's message", () => {
    const errors = { roomId: "bad room", name: "bad name" };
    expect(withoutFieldError(errors, "roomId")).toEqual({ name: "bad name" });
    expect(withoutFieldError(errors, "name")).toEqual({ roomId: "bad room" });
  });

  it("returns the same object when there is nothing to clear", () => {
    const errors = { name: "bad name" };
    expect(withoutFieldError(errors, "roomId")).toBe(errors);
  });

  it("does not change its input", () => {
    const errors = { roomId: "bad room" };
    withoutFieldError(errors, "roomId");
    expect(errors).toEqual({ roomId: "bad room" });
  });
});
