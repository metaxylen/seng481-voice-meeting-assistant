import { describe, expect, it } from "vitest";
import type { CameraError, CameraStatus } from "./rtc/contract";
import { cameraButtonModel, ROOM_CAMERA_LIMIT } from "./cameraButton";

const err = (kind: CameraError["kind"]): CameraError => ({ kind, message: kind });
const model = (status: CameraStatus, error: CameraError | null = null, supported = true, roomFull = false) =>
  cameraButtonModel(status, error, supported, roomFull);

describe("cameraButtonModel", () => {
  it("off: turn camera on, no note", () => {
    expect(model("off")).toMatchObject({
      label: "Turn camera on",
      title: "Turn camera on (V)",
      pressed: false,
      spinner: false,
      live: false,
      problem: false,
      note: null,
      action: null,
      icon: "off",
    });
  });

  it("starting: a spinner and its own label", () => {
    expect(model("starting")).toMatchObject({ label: "Starting camera", pressed: false, spinner: true, note: null });
  });

  it("starting has no tooltip, so a stale one cannot outlive it", () => {
    expect(model("starting").title).toBe("");
  });

  it("starting to on: the spinner and the starting label are gone, the live dot and its tooltip appear", () => {
    const before = model("starting");
    const after = model("on");
    expect(before).toMatchObject({ spinner: true, live: false, pressed: false });
    expect(after).toMatchObject({
      label: "Turn camera off",
      title: "Turn camera off (V)",
      spinner: false,
      live: true,
      pressed: true,
    });
  });

  it("on: pressed, live dot", () => {
    expect(model("on")).toMatchObject({ label: "Turn camera off", pressed: true, live: true, icon: "on", note: null });
  });

  it("denied: blocked note with Try again", () => {
    expect(model("denied", err("denied"))).toMatchObject({
      label: "Camera blocked",
      problem: true,
      icon: "blocked",
      note: "Camera blocked. Allow it in the browser address bar, then try again.",
      action: "retry",
    });
  });

  it("unavailable: no camera versus an insecure page", () => {
    expect(model("unavailable", err("no_camera"))).toMatchObject({
      label: "No camera",
      problem: true,
      note: "No camera found on this device.",
      action: "retry",
    });
    expect(model("unavailable", err("insecure_context"))).toMatchObject({
      label: "No camera",
      note: "The camera needs a secure page (https). Open the invite link from the tunnel address.",
      action: null,
    });
  });

  it("busy: another app holds the camera", () => {
    expect(model("busy", err("busy"))).toMatchObject({
      label: "Camera in use",
      problem: true,
      note: "Another app is using your camera. Close it, then try again.",
      action: "retry",
    });
  });

  it("limit: the sentence is built from the room limit", () => {
    expect(ROOM_CAMERA_LIMIT).toBe(4);
    expect(model("limit", err("limit"))).toMatchObject({
      label: "Camera limit reached",
      problem: true,
      note: "The room already has 4 cameras on. Ask someone to turn theirs off.",
      action: "retry",
    });
  });

  it("roomFull while off shows the limit state", () => {
    expect(model("off", null, true, true)).toMatchObject({ label: "Camera limit reached", problem: true, action: "retry" });
  });

  it("supported false behaves like unavailable", () => {
    expect(model("off", null, false)).toMatchObject({ label: "No camera", problem: true, note: "No camera found on this device." });
    expect(model("off", err("insecure_context"), false).action).toBeNull();
  });

  it("every status has its own label", () => {
    const labels = (["off", "starting", "on", "denied", "unavailable", "busy", "limit"] as const).map(
      (s) => model(s, s === "denied" || s === "busy" || s === "limit" ? err(s) : null).label,
    );
    expect(new Set(labels).size).toBe(7);
  });
});
