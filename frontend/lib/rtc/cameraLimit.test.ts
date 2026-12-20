import { describe, expect, it } from "vitest";
import { cameraButtonModel } from "../cameraButton";
import { visibleCameraStatus } from "./cameraLimit";

describe("visibleCameraStatus", () => {
  it("keeps the limit while the room is as full as when it was refused", () => {
    expect(visibleCameraStatus("limit", 4, 4)).toBe("limit");
    expect(visibleCameraStatus("limit", 4, 5)).toBe("limit");
  });

  it("leaves the limit by itself when another camera turns off", () => {
    expect(visibleCameraStatus("limit", 4, 3)).toBe("off");
    expect(visibleCameraStatus("limit", 4, 0)).toBe("off");
  });

  it("leaves the limit when the refused count is unknown", () => {
    expect(visibleCameraStatus("limit", null, 4)).toBe("off");
  });

  it("does not touch any other status", () => {
    for (const status of ["off", "starting", "on", "denied", "unavailable", "busy"] as const) {
      expect(visibleCameraStatus(status, 4, 0)).toBe(status);
    }
  });

  it("the button goes from 'Camera limit reached' to 'Turn camera on' as the count drops", () => {
    const label = (others: number) => {
      const status = visibleCameraStatus("limit", 4, others);
      return cameraButtonModel(status, null, true, status === "limit").label;
    };
    expect(label(4)).toBe("Camera limit reached");
    expect(label(3)).toBe("Turn camera on");
  });
});
