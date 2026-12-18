// The ready page's camera and mic preview (T-57), driven with injected fake devices.
import { describe, expect, it } from "vitest";
import { cameraError } from "@/lib/rtc/camera";
import type { CameraError } from "@/lib/rtc/contract";
import { asStream, FakeStream, FakeTrack } from "@/lib/rtc/testing/fakeRtc";
import { createLobbyPreview, type LobbyDeps } from "@/lib/useLobbyPreview";

type Opened = { stream: MediaStream } | { error: CameraError };

/** Fake devices: every open hands out a fresh stream (kept for the asserts) or the given error. */
function fakeDevices(opts: { camera?: CameraError; mic?: CameraError } = {}) {
  const videos: FakeStream[] = [];
  const mics: FakeStream[] = [];
  const meters: { closed: boolean }[] = [];
  let cameraCalls = 0;
  let micCalls = 0;
  let level = 0;
  const deps: LobbyDeps = {
    openCamera: async (): Promise<Opened> => {
      cameraCalls += 1;
      if (opts.camera) return { error: opts.camera };
      const s = new FakeStream([new FakeTrack("video")]);
      videos.push(s);
      return { stream: asStream(s) };
    },
    openMic: async (): Promise<Opened> => {
      micCalls += 1;
      if (opts.mic) return { error: opts.mic };
      const s = new FakeStream([new FakeTrack("audio")]);
      mics.push(s);
      return { stream: asStream(s) };
    },
    createMeter: () => {
      const meter = { closed: false };
      meters.push(meter);
      return {
        read: () => level,
        close: () => {
          meter.closed = true;
        },
      };
    },
    every: () => () => {},
  };
  return {
    deps,
    videos,
    mics,
    meters,
    setLevel: (v: number) => (level = v),
    cameraCalls: () => cameraCalls,
    micCalls: () => micCalls,
  };
}

const allStopped = (streams: FakeStream[]) => streams.every((s) => s.getTracks().every((t) => t.stopCalls > 0));

describe("createLobbyPreview", () => {
  it("starts with the camera and the meter on and reports the choice", async () => {
    const dev = fakeDevices();
    const lobby = createLobbyPreview(dev.deps);
    await lobby.start();
    const state = lobby.getState();
    expect(state.camera).toBe("on");
    expect(state.mic).toBe("on");
    expect(state.videoStream).not.toBeNull();
    expect(lobby.choice()).toEqual({ camera: true, mic: true });
    lobby.dispose();
  });

  it("tracks_stop_on_unmount", async () => {
    const dev = fakeDevices();
    const lobby = createLobbyPreview(dev.deps);
    await lobby.start();
    expect(dev.videos).toHaveLength(1);
    expect(dev.mics).toHaveLength(1);
    lobby.dispose();
    expect(allStopped(dev.videos)).toBe(true);
    expect(allStopped(dev.mics)).toBe(true);
    expect(dev.meters.every((m) => m.closed)).toBe(true);
    expect(lobby.getState().videoStream).toBeNull();
  });

  it("stops a camera that arrives after the page is gone", async () => {
    const dev = fakeDevices();
    const lobby = createLobbyPreview(dev.deps);
    const pending = lobby.start();
    lobby.dispose(); // Join pressed while the permission prompt was still open
    await pending;
    expect(dev.videos).toHaveLength(1);
    expect(allStopped(dev.videos)).toBe(true);
    expect(allStopped(dev.mics)).toBe(true);
    expect(lobby.getState().videoStream).toBeNull();
  });

  it("tracks_stop_on_camera_off", async () => {
    const dev = fakeDevices();
    const lobby = createLobbyPreview(dev.deps);
    await lobby.start();
    await lobby.toggleCamera();
    expect(allStopped(dev.videos)).toBe(true);
    expect(lobby.getState()).toMatchObject({ camera: "idle", cameraOn: false, videoStream: null });
    expect(allStopped(dev.mics)).toBe(false); // the meter keeps running
    expect(lobby.choice().camera).toBe(false);
    await lobby.toggleCamera();
    expect(dev.videos).toHaveLength(2);
    expect(lobby.getState().camera).toBe("on");
    lobby.dispose();
  });

  it("turning the mic off stops the meter and keeps the room's mic off", async () => {
    const dev = fakeDevices();
    const lobby = createLobbyPreview(dev.deps);
    await lobby.start();
    await lobby.toggleMic();
    expect(allStopped(dev.mics)).toBe(true);
    expect(dev.meters[0].closed).toBe(true);
    expect(lobby.getState()).toMatchObject({ mic: "idle", micOn: false });
    expect(lobby.choice()).toEqual({ camera: true, mic: false });
    lobby.dispose();
  });

  it("denied_sets_denied_and_disables_toggle", async () => {
    const dev = fakeDevices({ camera: cameraError("denied") });
    const lobby = createLobbyPreview(dev.deps);
    await lobby.start();
    expect(lobby.getState().camera).toBe("denied");
    expect(lobby.getState().cameraLocked).toBe(true);
    expect(lobby.getState().note).toMatch(/blocked/i);
    await lobby.toggleCamera();
    expect(dev.cameraCalls()).toBe(1); // the toggle does nothing while blocked
    expect(lobby.choice()).toEqual({ camera: false, mic: true }); // Join still works, camera off
    lobby.dispose();
  });

  it("no_device_sets_none", async () => {
    const dev = fakeDevices({ camera: cameraError("no_camera"), mic: cameraError("no_camera") });
    const lobby = createLobbyPreview(dev.deps);
    await lobby.start();
    const state = lobby.getState();
    expect(state.camera).toBe("none");
    expect(state.mic).toBe("none");
    expect(state.cameraLocked && state.micLocked).toBe(true);
    expect(state.note).toMatch(/camera or microphone/i); // one line that names both
    await lobby.toggleMic();
    expect(dev.micCalls()).toBe(1);
    expect(lobby.choice()).toEqual({ camera: false, mic: false });
    lobby.dispose();
  });

  it("a busy camera can be tried again", async () => {
    const dev = fakeDevices({ camera: cameraError("busy") });
    const lobby = createLobbyPreview(dev.deps);
    await lobby.start();
    expect(lobby.getState()).toMatchObject({ camera: "error", cameraLocked: false });
    await lobby.toggleCamera();
    expect(dev.cameraCalls()).toBe(2);
    lobby.dispose();
  });

  it("sends the smoothed level to listeners and silence to zero", async () => {
    let tick = () => {};
    const dev = fakeDevices();
    const lobby = createLobbyPreview({
      ...dev.deps,
      every: (fn) => {
        tick = fn;
        return () => {};
      },
    });
    const seen: number[] = [];
    lobby.subscribeLevel((v) => seen.push(v));
    await lobby.start();
    dev.setLevel(0.2);
    tick();
    tick();
    expect(seen.at(-1)).toBeGreaterThan(0);
    dev.setLevel(0);
    for (let i = 0; i < 80; i += 1) tick();
    expect(seen.at(-1)).toBeLessThan(0.01);
    lobby.dispose();
  });
});
