import { describe, expect, it } from "vitest";
import { validateJoinInput } from "./joinValidation";
import { newRoomCode } from "./roomCode";

describe("newRoomCode", () => {
  it("builds adjective-noun-number from the random source", () => {
    const rolls = [0, 0, 0];
    expect(newRoomCode(() => rolls.shift() ?? 0)).toBe("calm-otter-10");
  });

  it("stays valid as a room name for any roll", () => {
    for (const roll of [0, 0.25, 0.5, 0.999999]) {
      const code = newRoomCode(() => roll);
      expect(validateJoinInput(code, "Alp").roomId).toBeUndefined();
      expect(code.length).toBeLessThanOrEqual(40);
    }
  });
});
