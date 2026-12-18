export type JoinInfo = {
  roomId: string;
  name: string;
  language: string;
  tts: boolean;
  /** Ready page choice (T-57): the room starts with the camera on. Missing means off. */
  camera?: boolean;
  /** Ready page choice (T-57): the room starts with the hands-free mic listening. Missing means on. */
  mic?: boolean;
};

/** The recorded demo meeting (backend DEMO_ROOM_ID default). */
export const DEMO_ROOM_ID = "canli-demo";

/** Joining the demo room always reads aloud at first, however the visitor got there. */
export function withDemoReadAloud(info: JoinInfo): JoinInfo {
  return info.roomId === DEMO_ROOM_ID && !info.tts ? { ...info, tts: true } : info;
}

const KEY = "meeting-join-info";

export function saveJoinInfo(info: JoinInfo): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(info));
  } catch {
    // Storage can be blocked (private mode). The room page then redirects to /.
  }
}

/** Browser only. Returns "" when nothing is stored (or storage is blocked). */
export function readJoinInfoRaw(): string {
  try {
    return sessionStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

/** Browser only: call inside an effect or a client-only snapshot, never while server rendering. */
export function loadJoinInfo(): JoinInfo | null {
  return parseJoinInfo(readJoinInfoRaw());
}

export function parseJoinInfo(raw: string): JoinInfo | null {
  try {
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<JoinInfo>;
    if (
      typeof v.roomId === "string" &&
      typeof v.name === "string" &&
      typeof v.language === "string"
    ) {
      return {
        roomId: v.roomId,
        name: v.name,
        language: v.language,
        tts: v.tts === true,
        camera: v.camera === true,
        mic: v.mic !== false,
      };
    }
    return null;
  } catch {
    return null;
  }
}
