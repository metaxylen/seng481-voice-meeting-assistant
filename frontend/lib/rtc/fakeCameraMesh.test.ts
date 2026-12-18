import { describe, expect, it } from "vitest";
import { fakeFinish, fakeStart, fakeToggle, parseFakeCameraQuery } from "./fakeCameraMesh";

const on = { demoEnabled: true, envFlag: false };

describe("parseFakeCameraQuery", () => {
  it("reads the number of fake remote cameras", () => {
    expect(parseFakeCameraQuery("?fakecam=3", on)).toMatchObject({ remotes: 3, forcedState: null, peerState: null });
    expect(parseFakeCameraQuery("?fakecam=0", on)).toMatchObject({ remotes: 0 });
    expect(parseFakeCameraQuery("?fakecam=4&fakecam_extra=2", on)).toMatchObject({ remotes: 4, extras: 2 });
  });

  it("ignores a number above 4, below 0 or not a whole number", () => {
    expect(parseFakeCameraQuery("?fakecam=5", on)).toBeNull();
    expect(parseFakeCameraQuery("?fakecam=-1", on)).toBeNull();
    expect(parseFakeCameraQuery("?fakecam=2.5", on)).toBeNull();
    expect(parseFakeCameraQuery("", on)).toBeNull();
  });

  it("turns itself on in the demo room with two remotes", () => {
    expect(parseFakeCameraQuery("?demo=1", on)).toMatchObject({ remotes: 2 });
    expect(parseFakeCameraQuery("?demo=1&fakecam=0", on)).toMatchObject({ remotes: 0 });
    expect(parseFakeCameraQuery("", { demoEnabled: true, envFlag: true })).toMatchObject({ remotes: 2 });
  });

  it("reads the forced states", () => {
    expect(parseFakeCameraQuery("?fakecam=1&fakecam_state=denied", on)?.forcedState).toBe("denied");
    expect(parseFakeCameraQuery("?fakecam=1&fakecam_state=insecure", on)?.forcedState).toBe("insecure");
    expect(parseFakeCameraQuery("?fakecam=1&fakecam_state=starting", on)?.forcedState).toBe("starting");
    expect(parseFakeCameraQuery("?fakecam=1&fakecam_state=bogus", on)?.forcedState).toBeNull();
    expect(parseFakeCameraQuery("?fakecam=1&fakecam_peer=failed", on)?.peerState).toBe("failed");
    expect(parseFakeCameraQuery("?fakecam=1&fakecam_peer=connected", on)?.peerState).toBeNull();
    expect(parseFakeCameraQuery("?fakecam=1&fakecam_local=real", on)?.localReal).toBe(true);
  });

  it("is inert when demo mode is off", () => {
    const prod = { demoEnabled: false, envFlag: true };
    expect(parseFakeCameraQuery("?fakecam=3", prod)).toBeNull();
    expect(parseFakeCameraQuery("?demo=1", prod)).toBeNull();
  });
});

describe("the fake's camera state machine", () => {
  it("goes off, starting, on, off", () => {
    const starting = fakeStart("off");
    expect(starting).toEqual({ status: "starting", error: null });
    expect(fakeFinish(null)).toEqual({ status: "on", error: null });
    expect(fakeToggle("on")).toBe("stop");
    expect(fakeToggle("off")).toBe("start");
  });

  it("does nothing on toggle or start while starting, and start while on", () => {
    expect(fakeToggle("starting")).toBe("none");
    expect(fakeStart("starting")).toBeNull();
    expect(fakeStart("on")).toBeNull();
  });

  it("starts again from every error state", () => {
    for (const s of ["denied", "unavailable", "busy", "limit"] as const) {
      expect(fakeStart(s)).toEqual({ status: "starting", error: null });
      expect(fakeToggle(s)).toBe("start");
    }
  });

  it("ends a forced start in the forced state with the matching error", () => {
    expect(fakeFinish("denied")).toMatchObject({ status: "denied", error: { kind: "denied" } });
    expect(fakeFinish("unavailable")).toMatchObject({ status: "unavailable", error: { kind: "no_camera" } });
    expect(fakeFinish("insecure")).toMatchObject({ status: "unavailable", error: { kind: "insecure_context" } });
    expect(fakeFinish("busy")).toMatchObject({ status: "busy", error: { kind: "busy" } });
    expect(fakeFinish("limit")).toMatchObject({ status: "limit", error: { kind: "limit" } });
    expect(fakeFinish("starting")).toBeNull();
  });
});
