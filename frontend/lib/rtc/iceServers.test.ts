import { describe, expect, it } from "vitest";
import { buildIceServers, STUN_URL } from "@/lib/rtc/iceServers";

describe("buildIceServers", () => {
  it("has only STUN by default", () => {
    expect(buildIceServers({})).toEqual([{ urls: STUN_URL }]);
    expect(STUN_URL).toBe("stun:stun.l.google.com:19302");
  });

  it("adds TURN when url, username and credential are all set", () => {
    expect(
      buildIceServers({ turnUrl: "turn:turn.example.org:3478", turnUsername: "u", turnCredential: "secret" }),
    ).toEqual([{ urls: STUN_URL }, { urls: "turn:turn.example.org:3478", username: "u", credential: "secret" }]);
  });

  it("adds no TURN entry when one or two of the three are set", () => {
    const partial = [
      { turnUrl: "turn:a" },
      { turnUsername: "u" },
      { turnCredential: "c" },
      { turnUrl: "turn:a", turnUsername: "u" },
      { turnUrl: "turn:a", turnCredential: "c" },
      { turnUsername: "u", turnCredential: "c" },
    ];
    for (const settings of partial) expect(buildIceServers(settings)).toHaveLength(1);
  });

  it("splits several urls on commas and trims them, and accepts turns:", () => {
    const [, turn] = buildIceServers({
      turnUrl: " turn:a.example:3478 ,turns:a.example:5349?transport=tcp, ",
      turnUsername: "u",
      turnCredential: "c",
    });
    expect(turn.urls).toEqual(["turn:a.example:3478", "turns:a.example:5349?transport=tcp"]);
  });

  it("treats whitespace-only values as empty", () => {
    expect(buildIceServers({ turnUrl: "turn:a", turnUsername: "  ", turnCredential: "c" })).toHaveLength(1);
    expect(buildIceServers({ turnUrl: " , ", turnUsername: "u", turnCredential: "c" })).toHaveLength(1);
  });
});
