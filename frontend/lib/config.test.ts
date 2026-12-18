import { describe, expect, it } from "vitest";
import { BACKEND_HTTP_URL, BACKEND_WS_URL, sameOriginWsUrl, TTS_ENABLED } from "@/lib/config";

describe("config", () => {
  it("defaults to localhost websocket", () => {
    expect(BACKEND_WS_URL).toBe("ws://localhost:8000/ws");
  });

  it("defaults to localhost http", () => {
    expect(BACKEND_HTTP_URL).toBe("http://localhost:8000");
  });

  it("derives the same-origin websocket from the page address", () => {
    expect(sameOriginWsUrl("https:", "abc.trycloudflare.com")).toBe("wss://abc.trycloudflare.com/ws");
    expect(sameOriginWsUrl("http:", "192.168.1.20:3000")).toBe("ws://192.168.1.20:3000/ws");
  });

  it("turns read-aloud on (T-25)", () => {
    expect(TTS_ENABLED).toBe(true);
  });
});
