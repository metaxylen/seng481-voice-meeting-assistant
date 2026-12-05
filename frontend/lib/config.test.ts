import { describe, expect, it } from "vitest";
import { BACKEND_HTTP_URL, BACKEND_WS_URL, TTS_ENABLED } from "@/lib/config";

describe("config", () => {
  it("defaults to localhost websocket", () => {
    expect(BACKEND_WS_URL).toBe("ws://localhost:8000/ws");
  });

  it("defaults to localhost http", () => {
    expect(BACKEND_HTTP_URL).toBe("http://localhost:8000");
  });

  it("keeps read-aloud off until T-25", () => {
    expect(TTS_ENABLED).toBe(false);
  });
});
