/** Builds a shareable URL that pre-fills the room name on the join page (or opens demo mode directly). */
export function buildInviteUrl(origin: string, roomId: string, demo = false): string {
  const base = origin.replace(/\/+$/, "");
  const trimmed = roomId.trim();
  if (demo) {
    return `${base}/room/${encodeURIComponent(trimmed)}?demo=1`;
  }
  const params = new URLSearchParams({ room: trimmed });
  return `${base}/?${params.toString()}`;
}

/** Reads a pre-filled room ID from the join page query string, if present. */
export function parseInviteRoom(search: string): string {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  return (params.get("room") ?? "").trim();
}

/** The link the stage QR code encodes: the light audience page for one room (T-40). */
export function buildListenUrl(origin: string, roomId: string): string {
  return `${origin.replace(/\/+$/, "")}/listen/${encodeURIComponent(roomId.trim())}`;
}

/** The projector page for one room (T-39). */
export function buildStageUrl(origin: string, roomId: string): string {
  return `${origin.replace(/\/+$/, "")}/room/${encodeURIComponent(roomId.trim())}/stage`;
}

/** The address as people read it under the QR code: no scheme, no trailing slash. */
export function displayUrl(url: string): string {
  return url.replace(/^https?:\/\//, "").replace(/\/+$/, "");
}
