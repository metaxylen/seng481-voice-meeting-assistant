// The room's video tiles (T-50) as pure functions of the camera mesh, the people and who talks.
import type { CameraMesh } from "@/lib/rtc/contract";

export const MAX_TILES = 6;

export type TileState = "live" | "connecting" | "reconnecting" | "failed" | "off";

export type Tile = {
  id: string;
  name: string;
  language: string;
  self: boolean;
  kind: "video" | "avatar";
  state: TileState;
  stream: MediaStream | null;
  speaking: boolean;
  /** Their microphone as they reported it: on, off, or null while unknown (no badge then). */
  mic: boolean | null;
};

export type TileLayout = { columns: number; rows: number; lastRowCentered: boolean };

/** The parts of the mesh the tiles read. */
export type TileCamera = Pick<CameraMesh, "status" | "localStream" | "remoteStreams" | "peerStates" | "camerasOn">;

type Person = { participant_id: string; name: string; language: string };

// Video is the hero: 2 to 4 people sit in at most two rows (a 2x2 for four) so tiles stay big;
// a phone is always one or two columns.
const WIDE: Record<number, number> = { 1: 1, 2: 2, 3: 2, 4: 2, 5: 3, 6: 3 };
const COMPACT: Record<number, number> = { 1: 1, 2: 2, 3: 2, 4: 2, 5: 2, 6: 2 };

/** Columns and rows for 1 to 6 tiles; `compact` is a screen under 640 px. 0 counts as 1, 7+ as 6. */
export function tileLayout(count: number, compact: boolean): TileLayout {
  const n = Math.min(MAX_TILES, Math.max(1, Math.floor(count)));
  const columns = (compact ? COMPACT : WIDE)[n];
  const rows = Math.ceil(n / columns);
  return { columns, rows, lastRowCentered: n % columns !== 0 };
}

function selfTile(person: Person, camera: TileCamera, speaking: boolean, mic: boolean | null): Tile {
  const base = { id: person.participant_id, name: person.name, language: person.language, self: true, speaking, mic };
  if (camera.status === "on" && camera.localStream) {
    return { ...base, kind: "video", state: "live", stream: camera.localStream };
  }
  if (camera.status === "starting") return { ...base, kind: "video", state: "connecting", stream: null };
  return { ...base, kind: "avatar", state: "off", stream: null };
}

function remoteTile(person: Person, camera: TileCamera, speaking: boolean, mic: boolean | null): Tile {
  const id = person.participant_id;
  const base = { id, name: person.name, language: person.language, self: false, speaking, mic };
  if (!camera.camerasOn.includes(id)) return { ...base, kind: "avatar", state: "off", stream: null };
  const stream = camera.remoteStreams.get(id) ?? null;
  const peer = camera.peerStates.get(id);
  if (peer === "failed") return { ...base, kind: "video", state: "failed", stream: null };
  if (peer === "reconnecting") return { ...base, kind: "video", state: "reconnecting", stream };
  if (stream) return { ...base, kind: "video", state: "live", stream };
  return { ...base, kind: "video", state: "connecting", stream: null };
}

/**
 * One tile per person in the room, at most six: you first, then the server's join order. The
 * speaking set never reorders tiles. When someone must be left out, you and the speakers stay,
 * then people with a camera on, then the earliest joiners.
 */
export function buildTiles({
  participants,
  selfId,
  camera,
  speakingIds,
  mics = {},
}: {
  participants: readonly Person[];
  selfId: string | null | undefined;
  camera: TileCamera;
  speakingIds: ReadonlySet<string>;
  /** Mic state by participant id (yours included); a missing id is unknown. */
  mics?: Readonly<Record<string, boolean>>;
}): Tile[] {
  const self = participants.find((p) => p.participant_id === selfId);
  const others = participants.filter((p) => p.participant_id !== selfId);
  let kept = others;
  const room = MAX_TILES - (self ? 1 : 0);
  if (others.length > room) {
    const rank = (p: Person) =>
      speakingIds.has(p.participant_id) ? 0 : camera.camerasOn.includes(p.participant_id) ? 1 : 2;
    const chosen = new Set(
      others
        .map((p, i) => ({ p, i }))
        .sort((a, b) => rank(a.p) - rank(b.p) || a.i - b.i)
        .slice(0, room)
        .map(({ p }) => p.participant_id),
    );
    kept = others.filter((p) => chosen.has(p.participant_id));
  }
  const tiles = kept.map((p) => remoteTile(p, camera, speakingIds.has(p.participant_id), mics[p.participant_id] ?? null));
  return self ? [selfTile(self, camera, speakingIds.has(self.participant_id), mics[self.participant_id] ?? null), ...tiles] : tiles;
}
