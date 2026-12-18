import { afterEach, describe, expect, it, vi } from "vitest";
import { loadJoinInfo, parseJoinInfo, saveJoinInfo, withDemoReadAloud } from "@/lib/session";

describe("withDemoReadAloud", () => {
  const base = { roomId: "canli-demo", name: "Ayse", language: "tr", tts: false };
  it("turns read-aloud on in the demo room", () => {
    expect(withDemoReadAloud(base).tts).toBe(true);
  });
  it("leaves other rooms alone", () => {
    const other = { ...base, roomId: "team" };
    expect(withDemoReadAloud(other)).toBe(other);
  });
});

describe("camera and mic choice from the ready page (T-57)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("join_info_round_trips_camera_and_mic_choice", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    });
    const info = { roomId: "team", name: "Doruk", language: "tr", tts: true, camera: true, mic: false };
    saveJoinInfo(info);
    expect(loadJoinInfo()).toEqual(info);
    saveJoinInfo({ ...info, camera: false, mic: true });
    expect(loadJoinInfo()).toMatchObject({ camera: false, mic: true });
  });

  it("missing_choice_defaults_to_camera_off_mic_on", () => {
    const old = JSON.stringify({ roomId: "team", name: "Doruk", language: "tr", tts: false });
    expect(parseJoinInfo(old)).toEqual({ roomId: "team", name: "Doruk", language: "tr", tts: false, camera: false, mic: true });
    // Anything but a real boolean counts as no choice.
    const odd = JSON.stringify({ roomId: "team", name: "Doruk", language: "tr", camera: "yes", mic: 0 });
    expect(parseJoinInfo(odd)).toMatchObject({ camera: false, mic: true });
  });
});
