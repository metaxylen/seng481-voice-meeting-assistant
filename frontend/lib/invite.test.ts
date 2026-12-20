import { describe, expect, it } from "vitest";
import { buildInviteUrl, buildListenUrl, buildStageUrl, displayUrl, parseInviteRoom } from "./invite";

describe("invite helpers", () => {
  it("builds a join URL with the room query parameter", () => {
    expect(buildInviteUrl("https://meet.example.com/", "sprint-42")).toBe(
      "https://meet.example.com/?room=sprint-42",
    );
  });

  it("encodes spaces and special characters in the room ID", () => {
    const url = buildInviteUrl("http://localhost:3000", "ekip toplantısı");
    expect(parseInviteRoom(new URL(url).search)).toBe("ekip toplantısı");
  });

  it("builds a direct demo URL when demo mode is active", () => {
    expect(buildInviteUrl("http://localhost:3000", "demo", true)).toBe(
      "http://localhost:3000/room/demo?demo=1",
    );
  });

  it("returns an empty string when no room parameter is provided", () => {
    expect(parseInviteRoom("")).toBe("");
    expect(parseInviteRoom("?foo=bar")).toBe("");
  });
});

describe("audience and stage links", () => {
  it("builds the audience link from the page's own origin", () => {
    expect(buildListenUrl("https://abc.trycloudflare.com/", "hall-1")).toBe(
      "https://abc.trycloudflare.com/listen/hall-1",
    );
    expect(buildListenUrl("http://192.168.1.20:3000", " sınıf 1 ")).toBe(
      "http://192.168.1.20:3000/listen/s%C4%B1n%C4%B1f%201",
    );
  });

  it("builds the stage link", () => {
    expect(buildStageUrl("http://localhost:3000", "hall-1")).toBe(
      "http://localhost:3000/room/hall-1/stage",
    );
  });

  it("shows the link without the scheme", () => {
    expect(displayUrl("https://abc.trycloudflare.com/listen/hall-1")).toBe(
      "abc.trycloudflare.com/listen/hall-1",
    );
    expect(displayUrl("http://10.0.0.5:3000/")).toBe("10.0.0.5:3000");
  });
});
