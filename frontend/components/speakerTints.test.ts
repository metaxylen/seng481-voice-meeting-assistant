import { describe, expect, it } from "vitest";
import { assignTints } from "@/components/SpeakerChip";

describe("assignTints", () => {
  it("gives every speaker a different colour, and you amber", () => {
    const people = ["Serenay", "Lena", "Mark", "Ada", "Bo"].map((name) => ({ name, own: false }));
    const tints = assignTints([{ name: "Me", own: true }, ...people]);
    expect(tints.get("Me")).toBe("amber");
    expect(new Set([...tints.values()]).size).toBe(6);
  });
});
