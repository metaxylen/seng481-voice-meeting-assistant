// Open and stop the camera (T-49). Its own getUserMedia call, video only: a blocked or busy
// camera must never take the microphone down with it.
import { CAMERA_CONTENT_HINT, CAMERA_VIDEO_CONSTRAINTS, FALLBACK_VIDEO_CONSTRAINTS } from "@/lib/rtc/cameraQuality";
import type { CameraError, CameraStatus } from "@/lib/rtc/contract";

export const CAMERA_CONSTRAINTS: MediaStreamConstraints = { audio: false, video: CAMERA_VIDEO_CONSTRAINTS };

export type CameraDeps = {
  /** Defaults to `navigator.mediaDevices`. */
  mediaDevices?: Pick<MediaDevices, "getUserMedia"> | null;
  /** Defaults to `window.isSecureContext`. */
  secureContext?: boolean;
};

const MESSAGES: Record<CameraError["kind"], string> = {
  denied: "Camera permission was blocked.",
  no_camera: "No camera was found.",
  insecure_context: "The camera needs a secure page (https or localhost).",
  busy: "Another app is using the camera.",
  limit: "The room already has the maximum number of cameras on.",
  unknown: "The camera could not be started.",
};

export function cameraError(kind: CameraError["kind"]): CameraError {
  return { kind, message: MESSAGES[kind] };
}

function errorName(err: unknown): string {
  if (typeof err === "object" && err !== null && "name" in err) {
    const name = (err as { name: unknown }).name;
    if (typeof name === "string") return name;
  }
  return "";
}

/** Map a getUserMedia failure to one of the contract's error kinds. */
export function classifyCameraError(err: unknown, secureContext: boolean): CameraError {
  const name = errorName(err);
  if (!secureContext) return cameraError("insecure_context");
  if (name === "NotAllowedError" || name === "SecurityError") return cameraError("denied");
  if (name === "NotFoundError" || name === "OverconstrainedError") return cameraError("no_camera");
  if (name === "NotReadableError" || name === "AbortError") return cameraError("busy");
  return cameraError("unknown");
}

/** The button state that goes with an error. */
export function statusForError(error: CameraError): CameraStatus {
  switch (error.kind) {
    case "denied":
      return "denied";
    case "busy":
      return "busy";
    case "limit":
      return "limit";
    default:
      return "unavailable";
  }
}

function defaultSecureContext(): boolean {
  return typeof window !== "undefined" && window.isSecureContext === true;
}

function defaultMediaDevices(): Pick<MediaDevices, "getUserMedia"> | null {
  if (typeof navigator === "undefined" || !navigator.mediaDevices) return null;
  return typeof navigator.mediaDevices.getUserMedia === "function" ? navigator.mediaDevices : null;
}

/** False on an insecure page or in a browser without getUserMedia. */
export function cameraSupported(): boolean {
  return defaultSecureContext() && defaultMediaDevices() !== null;
}

/** Stop every track of a stream (the camera light goes out). */
export function stopStream(stream: MediaStream | null | undefined): void {
  if (!stream) return;
  for (const track of stream.getTracks()) track.stop();
}

export async function openCamera(
  deps: CameraDeps = {},
): Promise<{ stream: MediaStream } | { error: CameraError }> {
  const secure = deps.secureContext ?? defaultSecureContext();
  const devices = deps.mediaDevices === undefined ? defaultMediaDevices() : deps.mediaDevices;
  if (!secure || !devices) return { error: cameraError("insecure_context") };
  let stream: MediaStream;
  try {
    try {
      stream = await devices.getUserMedia(CAMERA_CONSTRAINTS);
    } catch (err) {
      // A camera that cannot meet the wish list still works with its own mode.
      if (errorName(err) !== "OverconstrainedError") throw err;
      stream = await devices.getUserMedia({ audio: false, video: FALLBACK_VIDEO_CONSTRAINTS });
    }
  } catch (err) {
    return { error: classifyCameraError(err, secure) };
  }
  // Video only: a browser that adds audio anyway loses that track here.
  for (const track of stream.getAudioTracks()) {
    track.stop();
    stream.removeTrack(track);
  }
  if (stream.getVideoTracks().length === 0) {
    stopStream(stream);
    return { error: cameraError("no_camera") };
  }
  for (const track of stream.getVideoTracks()) {
    try {
      track.contentHint = CAMERA_CONTENT_HINT;
    } catch {
      // Not every browser knows contentHint; the video is still fine.
    }
  }
  return { stream };
}
