import { describe, expect, it } from "vitest";
import { withDemoReadAloud } from "@/lib/session";

describe("withDemoReadAloud", () => {
  const base = { roomId: "canli-demo", name: "Ayse", language: "tr", tts: false };
  it("turns read-aloud on in the demo room", () => {
    expect(withDemoReadAloud(base).tts).toBe(true);
  });
  it("leaves other rooms alone", () => {
    const other = { ...base, roomId: "team" };
    expect(withDemoReadAloud(other)).toBe(other);
  });
});
