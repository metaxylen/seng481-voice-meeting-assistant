// What the camera button in the dock shows for each camera status (T-50), as a pure function.
import type { CameraError, CameraStatus } from "@/lib/rtc/contract";

/** Mirrors the backend default MAX_CAMERAS (DESIGN.md section 10). */
export const ROOM_CAMERA_LIMIT = 4;

export type CameraButtonModel = {
  label: string;
  /** Tooltip: the label plus the shortcut ("" while starting, see below). */
  title: string;
  /** aria-pressed: true exactly while the camera is on. */
  pressed: boolean;
  /** A small spinner while getUserMedia is pending. */
  spinner: boolean;
  /** The amber "you are on camera" dot. */
  live: boolean;
  /** A problem state: the button looks muted but stays enabled and opens the note. */
  problem: boolean;
  icon: "on" | "off" | "blocked";
  /** The sentence of the note above the dock, or null when there is nothing to explain. */
  note: string | null;
  /** The note's button: "retry" shows "Try again" and calls retry(). */
  action: "retry" | null;
};

const LIMIT_NOTE = `The room already has ${ROOM_CAMERA_LIMIT} cameras on. Ask someone to turn theirs off.`;

function base(label: string): Omit<CameraButtonModel, "icon" | "note" | "action" | "problem"> {
  return { label, title: `${label} (V)`, pressed: false, spinner: false, live: false };
}

function problem(label: string, note: string, action: "retry" | null, icon: "off" | "blocked" = "off"): CameraButtonModel {
  return { ...base(label), problem: true, icon, note, action };
}

export function cameraButtonModel(
  status: CameraStatus,
  error: CameraError | null,
  supported: boolean,
  roomFull: boolean,
): CameraButtonModel {
  const effective: CameraStatus =
    status === "on" || status === "starting" ? status : !supported ? "unavailable" : roomFull ? "limit" : status;
  switch (effective) {
    case "starting":
      // No tooltip while starting: a browser keeps showing a tooltip's old text while the mouse
      // rests on the button, and "Starting camera" would stay on screen after the camera is on.
      return { ...base("Starting camera"), title: "", spinner: true, problem: false, icon: "off", note: null, action: null };
    case "on":
      return { ...base("Turn camera off"), pressed: true, live: true, problem: false, icon: "on", note: null, action: null };
    case "denied":
      return problem(
        "Camera blocked",
        "Camera blocked. Allow it in the browser address bar, then try again.",
        "retry",
        "blocked",
      );
    case "unavailable":
      return error?.kind === "insecure_context"
        ? problem(
            "No camera",
            "The camera needs a secure page (https). Open the invite link from the tunnel address.",
            null,
            "blocked",
          )
        : problem("No camera", "No camera found on this device.", "retry", "blocked");
    case "busy":
      return problem("Camera in use", "Another app is using your camera. Close it, then try again.", "retry");
    case "limit":
      return problem("Camera limit reached", LIMIT_NOTE, "retry");
    default:
      return { ...base("Turn camera on"), problem: false, icon: "off", note: null, action: null };
  }
}
