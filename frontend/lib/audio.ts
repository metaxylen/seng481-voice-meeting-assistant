export const MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus",
] as const;

export const MAX_RECORD_SECONDS = 30;

function browserSupports(type: string): boolean {
  return typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(type);
}

/** First supported recording format, or null when the browser supports none. */
export function pickMimeType(
  isSupported: (type: string) => boolean = browserSupports,
): string | null {
  return MIME_CANDIDATES.find((type) => isSupported(type)) ?? null;
}

/** Base64 payload only, without a `data:` prefix. Async so the UI is never blocked. */
export async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunk = 0x8000; // keeps String.fromCharCode below the argument limit
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}
