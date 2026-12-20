import { describe, expect, it } from "vitest";
import { buildTiles, MAX_TILES, tileLayout, type TileCamera } from "./cameraTiles";

const stream = (id: string) => ({ id }) as unknown as MediaStream;
const person = (participant_id: string, name = participant_id, language = "en") => ({ participant_id, name, language });

const people = [person("p_1", "Serenay", "tr"), person("p_2", "Doruk"), person("p_3", "Elif", "tr")];

const camera = (over: Partial<TileCamera> = {}): TileCamera => ({
  status: "off",
  localStream: null,
  remoteStreams: new Map(),
  peerStates: new Map(),
  camerasOn: [],
  ...over,
});

const build = (over: Partial<TileCamera> = {}, speaking: string[] = [], selfId = "p_2", participants = people) =>
  buildTiles({ participants, selfId, camera: camera(over), speakingIds: new Set(speaking) });

describe("tileLayout", () => {
  it("follows the wide table", () => {
    expect(tileLayout(1, false)).toEqual({ columns: 1, rows: 1, lastRowCentered: false });
    expect(tileLayout(2, false)).toEqual({ columns: 2, rows: 1, lastRowCentered: false });
    expect(tileLayout(3, false)).toEqual({ columns: 2, rows: 2, lastRowCentered: true });
    expect(tileLayout(4, false)).toEqual({ columns: 2, rows: 2, lastRowCentered: false });
    expect(tileLayout(5, false)).toEqual({ columns: 3, rows: 2, lastRowCentered: true });
    expect(tileLayout(6, false)).toEqual({ columns: 3, rows: 2, lastRowCentered: false });
  });

  it("follows the compact (phone) table", () => {
    expect(tileLayout(1, true)).toEqual({ columns: 1, rows: 1, lastRowCentered: false });
    expect(tileLayout(2, true)).toEqual({ columns: 2, rows: 1, lastRowCentered: false });
    expect(tileLayout(3, true)).toEqual({ columns: 2, rows: 2, lastRowCentered: true });
    expect(tileLayout(4, true)).toEqual({ columns: 2, rows: 2, lastRowCentered: false });
    expect(tileLayout(5, true)).toEqual({ columns: 2, rows: 3, lastRowCentered: true });
    expect(tileLayout(6, true)).toEqual({ columns: 2, rows: 3, lastRowCentered: false });
  });

  it("clamps 0 to one tile and 7 or more to six", () => {
    expect(tileLayout(0, false)).toEqual(tileLayout(1, false));
    expect(tileLayout(7, false)).toEqual(tileLayout(6, false));
    expect(tileLayout(12, true)).toEqual(tileLayout(6, true));
  });
});

describe("tile mic state", () => {
  it("is null until reported, then follows the reports and yours", () => {
    const tiles = buildTiles({
      participants: people,
      selfId: "p_2",
      camera: camera(),
      speakingIds: new Set(),
      mics: { p_2: true, p_1: false },
    });
    expect(Object.fromEntries(tiles.map((t) => [t.id, t.mic]))).toEqual({ p_2: true, p_1: false, p_3: null });
  });
});

describe("buildTiles", () => {
  it("puts you first and keeps the server order for the others", () => {
    expect(build().map((t) => t.id)).toEqual(["p_2", "p_1", "p_3"]);
    expect(build()[0]).toMatchObject({ self: true, name: "Doruk", language: "en" });
  });

  it("keeps the order when the speaking set changes", () => {
    expect(build({}, ["p_3"]).map((t) => t.id)).toEqual(["p_2", "p_1", "p_3"]);
    expect(build({}, ["p_1", "p_3"]).map((t) => t.id)).toEqual(["p_2", "p_1", "p_3"]);
  });

  it("gives each remote tile its kind and state", () => {
    const a = stream("a");
    const tiles = build({
      camerasOn: ["p_1", "p_3"],
      remoteStreams: new Map([["p_1", a]]),
      peerStates: new Map([["p_1", "connected"], ["p_3", "connecting"]]),
    });
    expect(tiles[1]).toMatchObject({ id: "p_1", kind: "video", state: "live", stream: a });
    expect(tiles[2]).toMatchObject({ id: "p_3", kind: "video", state: "connecting", stream: null });
  });

  it("shows failed and reconnecting connections", () => {
    const a = stream("a");
    const tiles = build({
      camerasOn: ["p_1", "p_3"],
      remoteStreams: new Map([["p_1", a], ["p_3", stream("c")]]),
      peerStates: new Map([["p_1", "reconnecting"], ["p_3", "failed"]]),
    });
    expect(tiles[1]).toMatchObject({ kind: "video", state: "reconnecting", stream: a });
    expect(tiles[2]).toMatchObject({ kind: "video", state: "failed" });
  });

  it("makes an avatar tile for everyone whose camera is off", () => {
    const tiles = build({ camerasOn: ["p_1"], remoteStreams: new Map([["p_1", stream("a")]]) });
    expect(tiles[2]).toMatchObject({ id: "p_3", kind: "avatar", state: "off", stream: null });
    expect(tiles[0]).toMatchObject({ id: "p_2", kind: "avatar", state: "off" });
  });

  it("shows your own video only while localStream exists, connecting while starting", () => {
    const own = stream("me");
    expect(build({ status: "on", localStream: own, camerasOn: ["p_2"] })[0]).toMatchObject({
      kind: "video",
      state: "live",
      stream: own,
    });
    expect(build({ status: "starting" })[0]).toMatchObject({ kind: "video", state: "connecting", stream: null });
    expect(build({ status: "on", localStream: null, camerasOn: ["p_2"] })[0].state).not.toBe("live");
    expect(build({ status: "denied" })[0]).toMatchObject({ kind: "avatar", state: "off" });
  });

  it("sets the speaking flag exactly for the speaking set", () => {
    const tiles = build({}, ["p_1"]);
    expect(tiles.map((t) => t.speaking)).toEqual([false, true, false]);
  });

  it("makes no tile for a camera id that is not in participants", () => {
    const tiles = build({ camerasOn: ["p_9", "p_1"], remoteStreams: new Map([["p_9", stream("x")]]) });
    expect(tiles.map((t) => t.id)).toEqual(["p_2", "p_1", "p_3"]);
  });

  it("never makes more than six tiles and keeps you and the speakers", () => {
    const many = Array.from({ length: 9 }, (_, i) => person(`p_${i + 1}`));
    const tiles = build({}, ["p_9", "p_8"], "p_7", many);
    expect(tiles).toHaveLength(MAX_TILES);
    const ids = tiles.map((t) => t.id);
    expect(ids[0]).toBe("p_7");
    expect(ids).toContain("p_9");
    expect(ids).toContain("p_8");
    // still in server order after you
    expect(ids.slice(1)).toEqual([...ids.slice(1)].sort((a, b) => Number(a.slice(2)) - Number(b.slice(2))));
  });

  it("prefers people with a camera over people without when it must drop someone", () => {
    const many = Array.from({ length: 8 }, (_, i) => person(`p_${i + 1}`));
    const tiles = build({ camerasOn: ["p_8"] }, [], "p_1", many);
    expect(tiles.map((t) => t.id)).toContain("p_8");
  });

  it("has no self tile without a self id", () => {
    expect(build({}, [], "").every((t) => !t.self)).toBe(true);
  });
});
