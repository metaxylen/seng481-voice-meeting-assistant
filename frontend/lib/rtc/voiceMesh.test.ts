import { describe, expect, it } from "vitest";
import type { CameraClientMessage, RtcServerEvent } from "@/lib/rtc/contract";
import { createVoiceMesh } from "@/lib/rtc/voiceMesh";

class FakeSender {
  track: unknown = null;
  replaced: unknown[] = [];
  async replaceTrack(track: unknown) {
    this.replaced.push(track);
    this.track = track;
  }
}

class FakePc {
  static all: FakePc[] = [];
  signalingState = "stable";
  connectionState = "new";
  localDescription: { type: string; sdp: string } | null = null;
  remoteDescription: unknown = null;
  onicecandidate: unknown = null;
  ontrack: unknown = null;
  onnegotiationneeded: (() => void) | null = null;
  onconnectionstatechange: unknown = null;
  transceivers: { sender: FakeSender; receiver: { track: { kind: string } }; direction: string }[] = [];
  closed = false;
  constructor(readonly config: unknown) {
    FakePc.all.push(this);
  }
  addTransceiver(kind: string, init: { direction: string }) {
    const t = { sender: new FakeSender(), receiver: { track: { kind } }, direction: init.direction };
    this.transceivers.push(t);
    queueMicrotask(() => this.onnegotiationneeded?.());
    return t;
  }
  getTransceivers() {
    return this.transceivers;
  }
  async setLocalDescription() {
    const type = this.remoteDescription ? "answer" : "offer";
    this.localDescription = { type, sdp: `${type}-sdp` };
  }
  async setRemoteDescription(desc: { type: string }) {
    this.remoteDescription = desc;
    if (desc.type === "offer" && this.transceivers.length === 0) {
      this.transceivers.push({ sender: new FakeSender(), receiver: { track: { kind: "audio" } }, direction: "recvonly" });
    }
  }
  async addIceCandidate() {}
  async getStats() {
    return new Map();
  }
  close() {
    this.closed = true;
  }
}

const flush = () => new Promise((r) => setTimeout(r, 0));

function mesh(selfId: string) {
  const sent: CameraClientMessage[] = [];
  const core = createVoiceMesh({
    selfId,
    send: (m) => (sent.push(m), true),
    iceServers: [],
    createPeerConnection: (config) => new FakePc(config) as unknown as RTCPeerConnection,
    setTimer: () => 0,
    clearTimer: () => {},
    log: () => {},
  });
  return { core, sent };
}

const micStream = (track: object) => ({ getAudioTracks: () => [track] }) as unknown as MediaStream;
const liveTrack = { readyState: "live", kind: "audio" };

describe("voice mesh", () => {
  it("the smaller id offers on the voice channel, with the camera off", async () => {
    FakePc.all = [];
    const { core, sent } = mesh("p_1");
    core.setRoster(["p_1", "p_2"]);
    await flush();
    expect(FakePc.all).toHaveLength(1);
    expect(sent).toEqual([{ type: "rtc_offer", to: "p_2", sdp: "offer-sdp", channel: "voice" }]);
  });

  it("the larger id waits and answers, sending its mic track in the answer", async () => {
    FakePc.all = [];
    const { core, sent } = mesh("p_2");
    core.setMicStream(micStream(liveTrack));
    core.setRoster(["p_1", "p_2"]);
    await flush();
    expect(sent).toEqual([]); // nothing to offer: p_1 does that
    core.handleEvent({ type: "rtc_offer", from: "p_1", sdp: "o", channel: "voice" } as RtcServerEvent);
    await flush();
    expect(sent).toEqual([{ type: "rtc_answer", to: "p_1", sdp: "answer-sdp", channel: "voice" }]);
    const transceiver = FakePc.all[0].transceivers[0];
    expect(transceiver.direction).toBe("sendrecv");
    expect(transceiver.sender.track).toBe(liveTrack);
  });

  it("mic off mutes the line without renegotiating, mic on plugs the track back in", async () => {
    FakePc.all = [];
    const { core, sent } = mesh("p_1");
    core.setRoster(["p_1", "p_2"]);
    await flush();
    const sender = FakePc.all[0].transceivers[0].sender;
    core.setMicStream(micStream(liveTrack));
    await flush();
    expect(sender.track).toBe(liveTrack);
    core.setMicStream(null);
    await flush();
    expect(sender.track).toBeNull();
    expect(sent.filter((m) => m.type === "rtc_offer")).toHaveLength(1);
  });

  it("ignores video events and closes a link whose person left", async () => {
    FakePc.all = [];
    const { core } = mesh("p_1");
    core.setRoster(["p_1", "p_2"]);
    core.handleEvent({ type: "rtc_answer", from: "p_2", sdp: "x" });
    core.setRoster(["p_1"]);
    expect(FakePc.all[0].closed).toBe(true);
  });

  it("keeps an offer from a not-yet-listed person until the roster has them", async () => {
    FakePc.all = [];
    const { core, sent } = mesh("p_5");
    core.setRoster(["p_5"]);
    core.handleEvent({ type: "rtc_offer", from: "p_2", sdp: "o", channel: "voice" } as RtcServerEvent);
    expect(FakePc.all).toHaveLength(0);
    core.setRoster(["p_5", "p_2"]);
    await flush();
    expect(sent.some((m) => m.type === "rtc_answer")).toBe(true);
  });
});
