export type JoinInfo = {
  roomId: string;
  name: string;
  language: string;
  tts: boolean;
};

const KEY = "meeting-join-info";

export function saveJoinInfo(info: JoinInfo): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(info));
  } catch {
    // Storage can be blocked (private mode). The room page then redirects to /.
  }
}

/** Browser only: call inside an effect, never during server rendering. */
export function loadJoinInfo(): JoinInfo | null {
  try {
    const raw = sessionStorage.getItem(KEY);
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
      };
    }
    return null;
  } catch {
    return null;
  }
}
