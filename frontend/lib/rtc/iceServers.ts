// ICE servers for the camera connections (T-49): STUN always, TURN only when fully configured.

export const STUN_URL = "stun:stun.l.google.com:19302";

export type TurnSettings = {
  turnUrl?: string;
  turnUsername?: string;
  turnCredential?: string;
};

/**
 * Always the public STUN server; a TURN entry only when url, username and credential are all
 * set. `turnUrl` may list several urls separated by commas (`turn:` and `turns:`). The credential
 * appears nowhere but in that entry (never logged).
 */
export function buildIceServers({ turnUrl, turnUsername, turnCredential }: TurnSettings): RTCIceServer[] {
  const servers: RTCIceServer[] = [{ urls: STUN_URL }];
  const urls = (turnUrl ?? "")
    .split(",")
    .map((u) => u.trim())
    .filter((u) => u.length > 0);
  const username = (turnUsername ?? "").trim();
  const credential = (turnCredential ?? "").trim();
  if (urls.length > 0 && username && credential) {
    servers.push({ urls: urls.length === 1 ? urls[0] : urls, username, credential });
  }
  return servers;
}
