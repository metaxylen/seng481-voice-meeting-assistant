import { LANGUAGES } from "@/lib/languages";

/** "Guest 1234": four digits from `rand` (0 <= rand < 1), so tests can pin it. */
export function guestName(rand: number = Math.random()): string {
  return `Guest ${1000 + Math.floor(rand * 9000)}`;
}

/** First supported language in the browser's preference list ("tr-TR" counts as "tr"), else English. */
export function pickLanguage(browserLanguages: readonly string[]): string {
  for (const tag of browserLanguages) {
    const base = tag.toLowerCase().split("-")[0];
    if (LANGUAGES.some((l) => l.code === base)) return base;
  }
  return "en";
}

/** Optional ?name=...&lang=... overrides; anything invalid is dropped. */
export function parseDirectParams(search: string): { name?: string; lang?: string } {
  const params = new URLSearchParams(search);
  const name = (params.get("name") ?? "").trim().slice(0, 30);
  const lang = (params.get("lang") ?? "").trim().toLowerCase();
  return {
    ...(name ? { name } : {}),
    ...(LANGUAGES.some((l) => l.code === lang) ? { lang } : {}),
  };
}

/** Room to move to when a direct-join room has already ended: "team" -> "team-2" -> "team-3". */
export function nextRoomId(roomId: string): string {
  const m = /^(.*)-(\d{1,3})$/.exec(roomId);
  const suffix = m ? `-${Number(m[2]) + 1}` : "-2";
  const base = m ? m[1] : roomId;
  return base.slice(0, 40 - suffix.length) + suffix;
}
