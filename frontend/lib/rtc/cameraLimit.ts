// When does "Camera limit reached" stop being true? (T-50, review note N1)
import type { CameraStatus } from "@/lib/rtc/contract";

/**
 * After the server refused my camera ("limit") the button keeps saying so only while the room is
 * still as full as it was at that moment: `limitCount` other cameras were on, and `others` are on
 * now. When someone turns theirs off the count drops below it and the button goes back to
 * "Turn camera on" by itself, without a press. Any other status passes through unchanged.
 */
export function visibleCameraStatus(status: CameraStatus, limitCount: number | null, others: number): CameraStatus {
  if (status !== "limit") return status;
  return limitCount !== null && others >= limitCount ? "limit" : "off";
}
