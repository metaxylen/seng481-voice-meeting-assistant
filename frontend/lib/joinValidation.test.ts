import { describe, expect, it } from "vitest";
import { validateJoinInput } from "@/lib/joinValidation";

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
});
