import { describe, expect, it } from "vitest";
import { buildRtcMessage } from "@/lib/protocol";
import { routeServerMessage } from "@/lib/rtc/routing";
import {
  DUCKED_VOLUME,
  fingerprintOf,
  isVoiceEvent,
  makesOffer,
  micTrackToSend,
  voicePeers,
  voiceVolume,
} from "@/lib/rtc/voice";
import { micConstraints } from "@/lib/useHandsFreeMic";

describe("who connects to whom", () => {
  it("links every other speaker, whatever their camera state", () => {
    expect(voicePeers("p_2", ["p_1", "p_2", "p_3", "p_10"])).toEqual(["p_1", "p_3", "p_10"]);
  });

  it("never links yourself and ignores repeated ids", () => {
    expect(voicePeers("p_1", ["p_1", "p_2", "p_2"])).toEqual(["p_2"]);
  });

  it("covers a full room of six speakers", () => {
    const ids = ["p_1", "p_2", "p_3", "p_4", "p_5", "p_6"];
    expect(voicePeers("p_3", ids)).toHaveLength(5);
  });

  it("over the limit every browser keeps the same six people", () => {
    const ids = ["p_1", "p_2", "p_3", "p_4", "p_5", "p_6", "p_7"];
    expect(voicePeers("p_1", ids)).toEqual(["p_2", "p_3", "p_4", "p_5", "p_6"]);
    expect(voicePeers("p_7", ids)).toEqual([]);
  });

  it("exactly one side of a pair makes the offer", () => {
    expect(makesOffer("p_2", "p_9")).toBe(true);
    expect(makesOffer("p_9", "p_2")).toBe(false);
    expect(makesOffer("p_10", "p_9")).toBe(false);
  });
});

describe("what is sent and how loud", () => {
  const track = (readyState: "live" | "ended") => ({ readyState }) as MediaStreamTrack;
  const stream = (...tracks: MediaStreamTrack[]) => ({ getAudioTracks: () => tracks });

  it("sends the live mic track while the mic is on", () => {
    const live = track("live");
    expect(micTrackToSend(stream(track("ended"), live))).toBe(live);
  });

  it("sends nothing when the mic is off or its tracks ended", () => {
    expect(micTrackToSend(null)).toBeNull();
    expect(micTrackToSend(stream(track("ended")))).toBeNull();
    expect(micTrackToSend(stream())).toBeNull();
  });

  it("is silent when Hear voices is off and ducked during a dub", () => {
    expect(voiceVolume(true, false)).toBe(1);
    expect(voiceVolume(true, true)).toBe(DUCKED_VOLUME);
    expect(voiceVolume(false, false)).toBe(0);
    expect(voiceVolume(false, true)).toBe(0);
  });

  it("captures the mic with echo cancellation, noise suppression and gain control", () => {
    expect(micConstraints()).toEqual({ echoCancellation: true, noiseSuppression: true, autoGainControl: true });
    expect(micConstraints("abc").deviceId).toEqual({ exact: "abc" });
  });
});

describe("signaling channel", () => {
  it("tags voice events and leaves video events unchanged", () => {
    const voice = routeServerMessage({ type: "rtc_offer", from: "p_1", sdp: "v=0", channel: "voice" });
    expect(voice.event).toEqual({ type: "rtc_offer", from: "p_1", sdp: "v=0", channel: "voice" });
    const video = routeServerMessage({ type: "rtc_offer", from: "p_1", sdp: "v=0" });
    expect(video.event).toEqual({ type: "rtc_offer", from: "p_1", sdp: "v=0" });
    expect(isVoiceEvent(voice.event!)).toBe(true);
    expect(isVoiceEvent(video.event!)).toBe(false);
    expect(isVoiceEvent({ type: "rtc_close", participant_id: "p_1" })).toBe(false);
  });

  it("puts the channel on the wire only for voice", () => {
    expect(JSON.parse(buildRtcMessage({ type: "rtc_answer", to: "p_2", sdp: "x", channel: "voice" }))).toEqual({
      type: "rtc_answer",
      to: "p_2",
      sdp: "x",
      channel: "voice",
    });
    expect(JSON.parse(buildRtcMessage({ type: "rtc_answer", to: "p_2", sdp: "x" }))).toEqual({
      type: "rtc_answer",
      to: "p_2",
      sdp: "x",
    });
    const ice = JSON.parse(buildRtcMessage({ type: "rtc_ice", to: "p_2", candidate: { candidate: "c" }, channel: "voice" }));
    expect(ice.channel).toBe("voice");
  });

  it("reads the DTLS fingerprint of an offer", () => {
    expect(fingerprintOf("v=0\r\na=fingerprint:sha-256 AA:BB\r\n")).toBe("sha-256 AA:BB");
    expect(fingerprintOf("v=0\r\n")).toBeNull();
  });
});
