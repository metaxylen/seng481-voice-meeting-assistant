// Audience phones never send, receive or even load camera video (T-49).
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { INERT_CAMERA_CHANNEL, viewerCameraSend } from "@/lib/useViewerSocket";

const root = path.resolve(__dirname, "..", "..");
const source = (file: string) => readFileSync(path.join(root, file), "utf8");

/** Every source file under `dir` (relative to the frontend root). */
function filesUnder(dir: string): string[] {
  return readdirSync(path.join(root, dir)).flatMap((entry) => {
    const rel = `${dir}/${entry}`;
    return statSync(path.join(root, rel)).isDirectory() ? filesUnder(rel) : [rel];
  });
}

/** The files `entries` load, following every `@/...` import (what a bundler would pull in). */
function importClosure(entries: readonly string[]): string[] {
  const seen = new Set<string>();
  const queue = [...entries];
  while (queue.length > 0) {
    const file = queue.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    const text = source(file);
    for (const match of text.matchAll(/(?:from|import)\s+["']@\/([^"']+)["']/g)) {
      const base = match[1];
      const found = [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`, base].find(
        (candidate) => existsSync(path.join(root, candidate)) && statSync(path.join(root, candidate)).isFile(),
      );
      if (found) queue.push(found);
    }
  }
  return [...seen];
}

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

  it("the audience pages (app/listen) hold no camera code", () => {
    const files = filesUnder("app/listen");
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const text = source(file);
      expect(text, file).not.toMatch(/@\/lib\/rtc/);
      expect(text, file).not.toContain("getUserMedia");
      expect(text, file).not.toContain("RTCPeerConnection");
    }
  });

  it("everything the audience page loads is free of WebRTC and getUserMedia", () => {
    const closure = importClosure(["components/ListenScreen.tsx", ...filesUnder("app/listen").filter((f) => f.endsWith(".tsx"))]);
    expect(closure).toContain("lib/useViewerSocket.ts"); // the walk really reaches the socket hook
    for (const file of closure.filter((f) => f !== "lib/rtc/contract.ts")) {
      // (contract.ts only holds types; its comments name getUserMedia.)
      const text = source(file);
      expect(text, file).not.toContain("RTCPeerConnection");
      expect(text, file).not.toContain("getUserMedia");
    }
    // The only rtc modules it may reach are the wire types and the message router.
    const rtcFiles = closure.filter((f) => f.startsWith("lib/rtc/")).sort();
    expect(rtcFiles).toEqual(["lib/rtc/contract.ts", "lib/rtc/routing.ts"]);
  });

  it("the stage imports only useStageCameraMesh from the camera engine and never getUserMedia", () => {
    const text = source("components/StageScreen.tsx");
    const imports = [...text.matchAll(/import\s+([^;]*?)\s+from\s+["']@\/lib\/rtc[^"']*["']/g)].map((m) => m[1].trim());
    expect(imports).toEqual(["{ useStageCameraMesh }"]);
    expect(text).toContain('from "@/lib/rtc/useStageCameraMesh"');
    expect(text).not.toContain("getUserMedia");
    expect(text).not.toContain("useCameraMesh");
    expect(text).not.toContain("useRoomCamera");
    // The video box and the featuring hook only play streams; they never open one.
    for (const file of ["components/StageVideo.tsx", "lib/useFeaturedSpeaker.ts", "lib/stageVideo.ts", "lib/stageLayers.ts"]) {
      expect(source(file), file).not.toContain("getUserMedia");
      expect(source(file), file).not.toContain("RTCPeerConnection");
      expect(source(file), file).not.toMatch(/@\/lib\/rtc/);
    }
  });

  it.each(["components/ListenScreen.tsx", "components/StageScreen.tsx"])(
    "%s does not load the ready page's camera preview (T-57)",
    (file) => {
      const closure = importClosure([file]);
      expect(closure).not.toContain("components/LobbyPreview.tsx");
      expect(closure).not.toContain("lib/useLobbyPreview.ts");
      expect(source(file)).not.toMatch(/LobbyPreview|useLobbyPreview/);
    },
  );

  it("the microphone hook knows nothing about video", () => {
    expect(source("lib/useHandsFreeMic.ts")).not.toContain("video");
  });
});
