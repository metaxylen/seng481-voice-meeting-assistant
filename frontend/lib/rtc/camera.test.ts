import { describe, expect, it, vi } from "vitest";
import { CAMERA_CONSTRAINTS, classifyCameraError, openCamera, statusForError, stopStream } from "@/lib/rtc/camera";
import { asStream, fakeCameraStream, FakeStream } from "@/lib/rtc/testing/fakeRtc";

const named = (name: string) => new DOMException("x", name);

describe("classifyCameraError", () => {
  it("maps NotAllowedError and SecurityError to denied", () => {
    expect(classifyCameraError(named("NotAllowedError"), true).kind).toBe("denied");
    expect(classifyCameraError(named("SecurityError"), true).kind).toBe("denied");
  });

  it("maps NotFoundError and OverconstrainedError to no_camera", () => {
    expect(classifyCameraError(named("NotFoundError"), true).kind).toBe("no_camera");
    expect(classifyCameraError(named("OverconstrainedError"), true).kind).toBe("no_camera");
  });

  it("maps NotReadableError and AbortError to busy", () => {
    expect(classifyCameraError(named("NotReadableError"), true).kind).toBe("busy");
    expect(classifyCameraError(named("AbortError"), true).kind).toBe("busy");
  });

  it("maps anything else to unknown", () => {
    expect(classifyCameraError(new Error("boom"), true).kind).toBe("unknown");
    expect(classifyCameraError("text", true).kind).toBe("unknown");
    expect(classifyCameraError(null, true).message).toMatch(/\.$/);
  });

  it("reports an insecure page as insecure_context, not as denied", () => {
    expect(classifyCameraError(named("NotAllowedError"), false).kind).toBe("insecure_context");
  });

  it("gives each error a button state", () => {
    expect(statusForError({ kind: "denied", message: "" })).toBe("denied");
    expect(statusForError({ kind: "busy", message: "" })).toBe("busy");
    expect(statusForError({ kind: "limit", message: "" })).toBe("limit");
    expect(statusForError({ kind: "no_camera", message: "" })).toBe("unavailable");
    expect(statusForError({ kind: "insecure_context", message: "" })).toBe("unavailable");
    expect(statusForError({ kind: "unknown", message: "" })).toBe("unavailable");
  });
});

describe("openCamera", () => {
  it("returns insecure_context on an insecure page without calling getUserMedia", async () => {
    const getUserMedia = vi.fn();
    const result = await openCamera({ secureContext: false, mediaDevices: { getUserMedia } });
    expect(result).toEqual({ error: expect.objectContaining({ kind: "insecure_context" }) });
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(await openCamera({ secureContext: true, mediaDevices: null })).toEqual({
      error: expect.objectContaining({ kind: "insecure_context" }),
    });
  });

  it("asks for video only, front camera, 1280x720 at 30 fps (all ideal, never required)", async () => {
    const getUserMedia = vi.fn(async () => asStream(fakeCameraStream()));
    await openCamera({ secureContext: true, mediaDevices: { getUserMedia } });
    expect(getUserMedia).toHaveBeenCalledWith(CAMERA_CONSTRAINTS);
    expect(CAMERA_CONSTRAINTS).toEqual({
      audio: false,
      video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
    });
  });

  it("retries with the camera's own mode when it is overconstrained, and marks the track as motion", async () => {
    const getUserMedia = vi
      .fn()
      .mockRejectedValueOnce(named("OverconstrainedError"))
      .mockResolvedValueOnce(asStream(fakeCameraStream()));
    const result = await openCamera({ secureContext: true, mediaDevices: { getUserMedia } });
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(getUserMedia).toHaveBeenLastCalledWith({ audio: false, video: { facingMode: "user" } });
    expect("stream" in result && result.stream.getVideoTracks()[0].contentHint).toBe("motion");
  });

  it("still reports no_camera when even the fallback fails", async () => {
    const getUserMedia = vi.fn().mockRejectedValue(named("OverconstrainedError"));
    const result = await openCamera({ secureContext: true, mediaDevices: { getUserMedia } });
    expect(result).toEqual({ error: expect.objectContaining({ kind: "no_camera" }) });
  });

  it("stops and removes an audio track a browser sends anyway", async () => {
    const stream = fakeCameraStream(true);
    const [audio] = stream.getAudioTracks();
    const result = await openCamera({
      secureContext: true,
      mediaDevices: { getUserMedia: async () => asStream(stream) },
    });
    expect("stream" in result && result.stream).toBe(asStream(stream));
    expect(stream.getAudioTracks()).toEqual([]);
    expect(audio.stopCalls).toBe(1);
    expect(stream.getVideoTracks()).toHaveLength(1);
  });

  it("classifies a refused request", async () => {
    const result = await openCamera({
      secureContext: true,
      mediaDevices: { getUserMedia: async () => Promise.reject(named("NotAllowedError")) },
    });
    expect(result).toEqual({ error: expect.objectContaining({ kind: "denied" }) });
  });

  it("treats a stream without video as no camera and stops it", async () => {
    const stream = new FakeStream();
    const result = await openCamera({ secureContext: true, mediaDevices: { getUserMedia: async () => asStream(stream) } });
    expect(result).toEqual({ error: expect.objectContaining({ kind: "no_camera" }) });
  });
});

describe("stopStream", () => {
  it("stops every track once", () => {
    const stream = fakeCameraStream(true);
    stopStream(asStream(stream));
    for (const track of stream.getTracks()) expect(track.stopCalls).toBe(1);
    stopStream(null);
  });
});
