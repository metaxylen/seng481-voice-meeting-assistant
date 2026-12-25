// Which server message goes to the room or viewer reducer and which to the camera engine (T-49).
// Pure and free of WebRTC, so audience pages can import it without loading any of it.
import type { ServerMessage } from "@/lib/protocol";
import type { RtcServerEvent } from "@/lib/rtc/contract";

export type Routed = { state?: ServerMessage; event?: RtcServerEvent };

/** Video events keep their old shape; only live-voice events carry the tag. */
function voiceTag(channel: string | undefined): { channel?: "voice" } {
  return channel === "voice" ? { channel: "voice" } : {};
}

export function routeServerMessage(msg: ServerMessage): Routed {
  switch (msg.type) {
    case "rtc_offer":
    case "rtc_answer":
      return { event: { type: msg.type, from: msg.from, sdp: msg.sdp, ...voiceTag(msg.channel) } };
    case "rtc_ice":
      return { event: { type: "rtc_ice", from: msg.from, candidate: msg.candidate, ...voiceTag(msg.channel) } };
    case "rtc_close":
      return { event: { type: "rtc_close", participant_id: msg.participant_id } };
    case "error":
      // A full room is not a failure of the room: no red banner, the camera button says it.
      if (msg.code === "camera_limit") return { event: { type: "camera_limit" } };
      return { state: msg };
    default:
      return { state: msg };
  }
}
