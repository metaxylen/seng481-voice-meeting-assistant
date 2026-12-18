// Audience phones never send, receive or even load camera video (T-49).
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { INERT_CAMERA_CHANNEL, viewerCameraSend } from "@/lib/useViewerSocket";

const root = path.resolve(__dirname, "..", "..");
const source = (file: string) => readFileSync(path.join(root, file), "utf8");

describe("no camera code outside the rooms", () => {
  it.each(["components/ListenScreen.tsx", "components/Reactions.tsx", "lib/viewerState.ts"])(
    "%s imports nothing from @/lib/rtc and never touches getUserMedia or RTCPeerConnection",
    (file) => {
      const text = source(file);
      expect(text).not.toMatch(/from\s+["']@\/lib\/rtc/);
      expect(text).not.toContain("getUserMedia");
      expect(text).not.toContain("RTCPeerConnection");
    },
  );

  it("the routing module the viewer socket loads holds no WebRTC code", () => {
    const text = source("lib/rtc/routing.ts");
    expect(text).not.toContain("RTCPeerConnection");
    expect(text).not.toContain("getUserMedia");
    expect(text).not.toMatch(/from\s+["']@\/lib\/rtc\/(mesh|peerLink|camera|use)/);
  });

  it("an audience phone's camera channel cannot send and never subscribes", () => {
    const sent: string[] = [];
    const sendRaw = (payload: string) => (sent.push(payload), true);
    expect(viewerCameraSend("viewer", { type: "camera", on: true }, sendRaw)).toBe(false);
    expect(viewerCameraSend("viewer", { type: "rtc_offer", to: "p_1", sdp: "v=0" }, sendRaw)).toBe(false);
    expect(sent).toEqual([]);
    expect(INERT_CAMERA_CHANNEL.send({ type: "rtc_ice", to: "p_1", candidate: {} })).toBe(false);
    expect(INERT_CAMERA_CHANNEL.cameras).toEqual([]);
    const unsubscribe = INERT_CAMERA_CHANNEL.subscribe(() => {
      throw new Error("a phone never hears signaling");
    });
    unsubscribe();
    expect(source("lib/useViewerSocket.ts")).toMatch(/role === "viewer"\s*\?\s*INERT_CAMERA_CHANNEL/);
  });

  it("the stage may send signaling but never a camera message", () => {
    const sent: string[] = [];
    const sendRaw = (payload: string) => (sent.push(payload), true);
    expect(viewerCameraSend("stage", { type: "camera", on: true }, sendRaw)).toBe(false);
    expect(viewerCameraSend("stage", { type: "rtc_offer", to: "p_1", sdp: "v=0" }, sendRaw)).toBe(true);
    expect(sent).toEqual(['{"type":"rtc_offer","to":"p_1","sdp":"v=0"}']);
  });

  it("the microphone hook knows nothing about video", () => {
    expect(source("lib/useHandsFreeMic.ts")).not.toContain("video");
  });
});
