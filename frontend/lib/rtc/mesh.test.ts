import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CameraClientMessage, RtcServerEvent } from "@/lib/rtc/contract";
import { createCameraMesh, MAX_AUTO_REBUILDS, type CameraMeshCore, type CameraMeshCoreOptions } from "@/lib/rtc/mesh";
import { GATHER_TIMEOUT_MS } from "@/lib/rtc/peerLink";
import {
  asFake,
  asStream,
  fakeCameraStream,
  FakePeerConnection,
  flush,
  type FakeStatsReport,
} from "@/lib/rtc/testing/fakeRtc";

const created = () => FakePeerConnection.created;

function options(selfId: string, send: (m: CameraClientMessage) => boolean, extra: Partial<CameraMeshCoreOptions> = {}) {
  return {
    role: "speaker" as const,
    selfId,
    send,
    iceServers: [{ urls: "stun:example" }],
    createPeerConnection: (config: RTCConfiguration) => new FakePeerConnection(config) as unknown as RTCPeerConnection,
    setTimer: (fn: () => void, ms: number) => setTimeout(fn, ms),
    clearTimer: (h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>),
    log: () => {},
    ...extra,
  };
}

function lonely(selfId: string, extra: Partial<CameraMeshCoreOptions> = {}) {
  const sent: CameraClientMessage[] = [];
  const mesh = createCameraMesh(options(selfId, (m) => (sent.push(m), true), extra));
  return { mesh, sent };
}

const toEvent = (m: CameraClientMessage, from: string): RtcServerEvent => {
  if (m.type === "camera") throw new Error("camera is not relayed by the test network");
  if (m.type === "rtc_ice") return { type: "rtc_ice", from, candidate: m.candidate };
  return { type: m.type, from, sdp: m.sdp };
};

/** Several meshes wired like the server relays them: each message reaches only `to`. */
class Net {
  meshes = new Map<string, CameraMeshCore>();
  queue: { from: string; message: CameraClientMessage }[] = [];

  add(id: string, role: "speaker" | "stage" = "speaker") {
    const mesh = createCameraMesh(options(id, (message) => (this.queue.push({ from: id, message }), true), { role }));
    this.meshes.set(id, mesh);
    return mesh;
  }

  async pump(): Promise<void> {
    await flush();
    for (let round = 0; round < 40 && this.queue.length > 0; round += 1) {
      for (const { from, message } of this.queue.splice(0)) {
        if (message.type === "camera") continue;
        this.meshes.get(message.to)?.handleEvent(toEvent(message, from));
      }
      await flush();
    }
  }
}

const offerFrom = (from: string, sends = true): RtcServerEvent => ({
  type: "rtc_offer",
  from,
  sdp: JSON.stringify({ by: 900, sends, recv: true, gen: 0, n: 1 }),
});

beforeEach(() => FakePeerConnection.reset());
afterEach(() => vi.useRealTimers());

describe("createCameraMesh, speaker role", () => {
  it("camera on makes one link per other speaker, none to itself and none outside the roster", async () => {
    const { mesh, sent } = lonely("p_1");
    mesh.setRoster({ participantIds: ["p_1", "p_2", "p_3"], camerasOn: ["p_1"] });
    expect(created()).toHaveLength(0);
    mesh.setLocalStream(asStream(fakeCameraStream()));
    await flush();
    expect(created()).toHaveLength(2);
    expect(sent.filter((m) => m.type === "rtc_offer").map((m) => (m as { to: string }).to).sort()).toEqual([
      "p_2",
      "p_3",
    ]);
    expect([...mesh.getSnapshot().peerStates.keys()].sort()).toEqual(["p_2", "p_3"]);
  });

  it("camera off makes no link and answers an incoming offer with a receive-only line", async () => {
    const { mesh, sent } = lonely("p_2");
    mesh.setRoster({ participantIds: ["p_1", "p_2"], camerasOn: ["p_1"] });
    await flush();
    expect(created()).toHaveLength(0);
    mesh.handleEvent(offerFrom("p_1"));
    await flush();
    expect(created()).toHaveLength(1);
    expect(sent.map((m) => m.type)).toEqual(["rtc_answer"]);
    const pc = created()[0];
    expect(pc.getTransceivers().map((t) => t.direction)).toEqual(["recvonly"]);
    expect(pc.sendsVideo).toBe(false);
    expect(mesh.getSnapshot().remoteStreams.get("p_1")).toBe(asStream(pc.remoteStream));
  });

  it("drops rtc_answer and rtc_ice for an unknown id", async () => {
    const { mesh } = lonely("p_2");
    mesh.setRoster({ participantIds: ["p_1", "p_2"], camerasOn: [] });
    mesh.handleEvent({ type: "rtc_answer", from: "p_1", sdp: "{}" });
    mesh.handleEvent({ type: "rtc_ice", from: "p_1", candidate: { candidate: "c" } });
    await flush();
    expect(created()).toHaveLength(0);
  });

  it("ignores an offer from an unknown id while its camera is off", async () => {
    const { mesh, sent } = lonely("p_2");
    mesh.setRoster({ participantIds: ["p_2"], camerasOn: [] });
    mesh.handleEvent(offerFrom("p_8"));
    await flush();
    expect(created()).toHaveLength(0);
    expect(sent).toEqual([]);
  });

  it("answers that offer once the roster catches up (participants arrive after the offer)", async () => {
    const { mesh, sent } = lonely("p_2");
    mesh.setRoster({ participantIds: ["p_2"], camerasOn: [] });
    mesh.handleEvent(offerFrom("p_8"));
    mesh.handleEvent({ type: "rtc_ice", from: "p_8", candidate: { candidate: "candidate:x" } });
    mesh.setRoster({ participantIds: ["p_2", "p_8"], camerasOn: ["p_8"] });
    await flush();
    expect(sent.map((m) => m.type)).toEqual(["rtc_answer"]);
    expect(created()[0].addedCandidates).toEqual([{ candidate: "candidate:x" }]);
  });

  it.each([
    ["p_1 first", ["p_1", "p_2"]],
    ["p_2 first", ["p_2", "p_1"]],
    ["both at once", ["both"]],
  ])("either side may offer first and the glare rule settles a collision (%s)", async (_label, order) => {
    const net = new Net();
    const a = net.add("p_1");
    const b = net.add("p_2");
    const roster = { participantIds: ["p_1", "p_2"], camerasOn: ["p_1", "p_2"] };
    a.setRoster(roster);
    b.setRoster(roster);
    if (order[0] === "both") {
      a.setLocalStream(asStream(fakeCameraStream()));
      b.setLocalStream(asStream(fakeCameraStream()));
    } else {
      for (const id of order) {
        net.meshes.get(id)?.setLocalStream(asStream(fakeCameraStream()));
        await net.pump();
      }
    }
    await net.pump();
    expect(a.getSnapshot().remoteStreams.has("p_2")).toBe(true);
    expect(b.getSnapshot().remoteStreams.has("p_1")).toBe(true);
    for (const pc of created()) expect(pc.signalingState).toBe("stable");
  });

  it("a speaker leaving the roster closes its link and removes its stream", async () => {
    const net = new Net();
    const a = net.add("p_1");
    const b = net.add("p_2");
    const roster = { participantIds: ["p_1", "p_2"], camerasOn: ["p_1", "p_2"] };
    a.setRoster(roster);
    b.setRoster(roster);
    a.setLocalStream(asStream(fakeCameraStream()));
    b.setLocalStream(asStream(fakeCameraStream()));
    await net.pump();
    expect(a.getSnapshot().remoteStreams.has("p_2")).toBe(true);
    const pcToB = created().find((pc) => !pc.closed && a.getSnapshot().peerStates.has("p_2"));
    a.setRoster({ participantIds: ["p_1"], camerasOn: ["p_1"] });
    expect(a.getSnapshot().remoteStreams.has("p_2")).toBe(false);
    expect(a.getSnapshot().peerStates.has("p_2")).toBe(false);
    expect(pcToB).toBeDefined();
    expect(created().filter((pc) => pc.closed)).toHaveLength(1);
  });

  it("rtc_close closes the link", async () => {
    const { mesh } = lonely("p_1");
    mesh.setRoster({ participantIds: ["p_1", "p_2"], camerasOn: ["p_1"] });
    mesh.setLocalStream(asStream(fakeCameraStream()));
    await flush();
    mesh.handleEvent({ type: "rtc_close", participant_id: "p_2" });
    expect(created()[0].closed).toBe(true);
    expect(mesh.getSnapshot().peerStates.size).toBe(0);
  });

  it("close() (a changed selfId or an ended meeting) closes every link and stops nothing it does not own", async () => {
    const { mesh } = lonely("p_1");
    const camera = fakeCameraStream();
    mesh.setRoster({ participantIds: ["p_1", "p_2", "p_3"], camerasOn: ["p_1"] });
    mesh.setLocalStream(asStream(camera));
    await flush();
    mesh.close();
    expect(created().every((pc) => pc.closed)).toBe(true);
    expect(camera.getVideoTracks()[0].stopCalls).toBe(0); // the hook stops the camera
    mesh.setRoster({ participantIds: ["p_1", "p_4"], camerasOn: ["p_4"] });
    mesh.handleEvent(offerFrom("p_4"));
    await flush();
    expect(created()).toHaveLength(2);
  });

  it("closes a link that is no longer useful but keeps one that still receives a camera", async () => {
    const { mesh } = lonely("p_1");
    mesh.setRoster({ participantIds: ["p_1", "p_2", "p_3"], camerasOn: ["p_1", "p_2"] });
    mesh.setLocalStream(asStream(fakeCameraStream()));
    await flush();
    const [toP2, toP3] = created();
    mesh.setLocalStream(null);
    mesh.setRoster({ participantIds: ["p_1", "p_2", "p_3"], camerasOn: ["p_2"] });
    expect(toP2.closed).toBe(false);
    expect(toP3.closed).toBe(true);
    expect([...mesh.getSnapshot().peerStates.keys()]).toEqual(["p_2"]);
  });

  it("drops an audio track from the local stream", () => {
    const { mesh } = lonely("p_1");
    const camera = fakeCameraStream(true);
    const [audio] = camera.getAudioTracks();
    mesh.setLocalStream(asStream(camera));
    expect(audio.stopCalls).toBe(1);
    expect(camera.getAudioTracks()).toEqual([]);
  });

  it("reconnectPeer rebuilds the connection to one person", async () => {
    const { mesh } = lonely("p_1");
    mesh.setRoster({ participantIds: ["p_1", "p_2"], camerasOn: ["p_1"] });
    mesh.setLocalStream(asStream(fakeCameraStream()));
    await flush();
    mesh.reconnectPeer("p_2");
    await flush();
    expect(created()).toHaveLength(2);
    expect(created()[0].closed).toBe(true);
    expect(created()[1].closed).toBe(false);
    expect(created()[1].offersMade).toBe(1);
  });

  it("replaces a stalled connection with a fresh one, at most MAX_AUTO_REBUILDS times until it connects", async () => {
    vi.useFakeTimers();
    const { mesh, sent } = lonely("p_1");
    mesh.setRoster({ participantIds: ["p_1", "p_2"], camerasOn: ["p_1", "p_2"] });
    mesh.setLocalStream(asStream(fakeCameraStream()));
    await flush();
    expect(created()).toHaveLength(1);
    for (let rebuild = 1; rebuild <= MAX_AUTO_REBUILDS; rebuild += 1) {
      vi.advanceTimersByTime(GATHER_TIMEOUT_MS);
      await flush();
      expect(created()).toHaveLength(rebuild + 1);
      expect(created()[rebuild - 1].closed).toBe(true);
      expect(created()[rebuild].offersMade).toBe(1); // the fresh connection negotiates again
    }
    vi.advanceTimersByTime(GATHER_TIMEOUT_MS * 3);
    await flush();
    expect(created()).toHaveLength(MAX_AUTO_REBUILDS + 1);
    expect(sent.filter((m) => m.type === "rtc_offer")).toHaveLength(MAX_AUTO_REBUILDS + 1);
    mesh.close();
  });

  it("a connection that came up earns its rebuilds back", async () => {
    vi.useFakeTimers();
    const { mesh } = lonely("p_1");
    mesh.setRoster({ participantIds: ["p_1", "p_2"], camerasOn: ["p_1", "p_2"] });
    mesh.setLocalStream(asStream(fakeCameraStream()));
    await flush();
    vi.advanceTimersByTime(GATHER_TIMEOUT_MS);
    await flush();
    expect(created()).toHaveLength(2);
    created()[1].emitIceCandidate({ candidate: "candidate:host", sdpMid: "0", sdpMLineIndex: 0 });
    created()[1].setConnectionState("connected");
    mesh.reconnectPeer("p_2"); // later, a manual "Reconnect"
    await flush();
    for (let i = 0; i < MAX_AUTO_REBUILDS; i += 1) {
      vi.advanceTimersByTime(GATHER_TIMEOUT_MS);
      await flush();
    }
    expect(created()).toHaveLength(3 + MAX_AUTO_REBUILDS);
    mesh.close();
  });

  it("rebuilds the link when an offer cannot be applied to the old connection", async () => {
    const { mesh, sent } = lonely("p_2");
    mesh.setRoster({ participantIds: ["p_1", "p_2"], camerasOn: ["p_1"] });
    mesh.handleEvent(offerFrom("p_1"));
    await flush();
    created()[0].rejectRemoteOffers = 1;
    mesh.handleEvent(offerFrom("p_1"));
    await flush();
    expect(created()).toHaveLength(2);
    expect(created()[0].closed).toBe(true);
    expect(sent.map((m) => m.type)).toEqual(["rtc_answer", "rtc_answer"]);
  });
});

describe("createCameraMesh, stage role", () => {
  it("creates one receive-only link per camera, adds no track, ignores offers, and closes when a camera goes off", async () => {
    const { mesh, sent } = lonely("p_9", { role: "stage" });
    mesh.setRoster({ participantIds: ["p_1", "p_2", "p_3"], camerasOn: ["p_1", "p_3"] });
    await flush();
    expect(created()).toHaveLength(2);
    for (const pc of created()) {
      expect(pc.getTransceivers().map((t) => t.direction)).toEqual(["recvonly"]);
      expect(pc.sendsVideo).toBe(false);
    }
    expect(sent.filter((m) => m.type === "rtc_offer").map((m) => (m as { to: string }).to)).toEqual(["p_1", "p_3"]);
    mesh.handleEvent(offerFrom("p_2"));
    await flush();
    expect(created()).toHaveLength(2);
    mesh.setRoster({ participantIds: ["p_1", "p_2", "p_3"], camerasOn: ["p_3"] });
    expect(created()[0].closed).toBe(true);
    expect([...mesh.getSnapshot().peerStates.keys()]).toEqual(["p_3"]);
  });

  it("receives a speaker's camera end to end", async () => {
    const net = new Net();
    const speaker = net.add("p_1");
    const stage = net.add("p_9", "stage");
    speaker.setRoster({ participantIds: ["p_1", "p_2"], camerasOn: ["p_1"] });
    speaker.setLocalStream(asStream(fakeCameraStream()));
    stage.setRoster({ participantIds: ["p_1", "p_2"], camerasOn: ["p_1"] });
    await net.pump();
    expect(stage.getSnapshot().remoteStreams.has("p_1")).toBe(true);
    expect(speaker.getSnapshot().remoteStreams.has("p_9")).toBe(false); // the stage sends nothing
    expect(speaker.getSnapshot().peerStates.has("p_9")).toBe(true);
    // The stage leaving: the speaker hears rtc_close and closes that link.
    speaker.handleEvent({ type: "rtc_close", participant_id: "p_9" });
    expect(speaker.getSnapshot().peerStates.has("p_9")).toBe(false);
  });
});

describe("createCameraMesh snapshots, debug and cleanup", () => {
  it("keeps the map objects while nothing changes and replaces them on a real change", async () => {
    const { mesh } = lonely("p_2");
    const changes = vi.fn();
    mesh.subscribe(changes);
    mesh.setRoster({ participantIds: ["p_1", "p_2"], camerasOn: ["p_1"] });
    mesh.handleEvent(offerFrom("p_1"));
    await flush();
    const first = mesh.getSnapshot();
    const calls = changes.mock.calls.length;
    mesh.setRoster({ participantIds: ["p_1", "p_2"], camerasOn: ["p_1"] });
    await mesh.debug();
    expect(mesh.getSnapshot()).toBe(first);
    expect(mesh.getSnapshot().remoteStreams).toBe(first.remoteStreams);
    expect(mesh.getSnapshot().peerStates).toBe(first.peerStates);
    expect(changes.mock.calls.length).toBe(calls);
    asFake(created()[0] as unknown as RTCPeerConnection).setConnectionState("connected");
    const second = mesh.getSnapshot();
    expect(second.peerStates).not.toBe(first.peerStates);
    expect(second.remoteStreams).toBe(first.remoteStreams);
    expect(second.peerStates.get("p_1")).toBe("connected");
    expect(changes.mock.calls.length).toBe(calls + 1);
  });

  it("close() leaves no timers and no subscriptions", async () => {
    vi.useFakeTimers();
    const { mesh } = lonely("p_1");
    const changes = vi.fn();
    mesh.subscribe(changes);
    mesh.setRoster({ participantIds: ["p_1", "p_2"], camerasOn: ["p_1"] });
    mesh.setLocalStream(asStream(fakeCameraStream()));
    await flush();
    created()[0].setConnectionState("failed");
    // The ICE restart timer plus the gather check armed by the offer (PR #60 review fix).
    expect(vi.getTimerCount()).toBe(2);
    mesh.close();
    expect(vi.getTimerCount()).toBe(0);
    const calls = changes.mock.calls.length;
    created()[0].setConnectionState("connected");
    mesh.setRoster({ participantIds: ["p_1", "p_3"], camerasOn: ["p_3"] });
    expect(changes.mock.calls.length).toBe(calls);
  });

  it("debug() returns one entry per peer with the selected candidate type and video numbers", async () => {
    let now = 1_000;
    const { mesh } = lonely("p_1", { now: () => now });
    mesh.setRoster({ participantIds: ["p_1", "p_2", "p_3"], camerasOn: ["p_1"] });
    mesh.setLocalStream(asStream(fakeCameraStream()));
    await flush();
    const stats = (bytes: number): FakeStatsReport[] => [
      { id: "pair", type: "candidate-pair", nominated: true, state: "succeeded", localCandidateId: "l", remoteCandidateId: "r", currentRoundTripTime: 0.012 },
      { id: "old", type: "candidate-pair", nominated: false, state: "failed", localCandidateId: "x", remoteCandidateId: "r" },
      { id: "l", type: "local-candidate", candidateType: "srflx" },
      { id: "x", type: "local-candidate", candidateType: "relay" },
      { id: "r", type: "remote-candidate", candidateType: "host" },
      { id: "in", type: "inbound-rtp", kind: "video", frameWidth: 640, frameHeight: 360, framesPerSecond: 24, packetsLost: 3, bytesReceived: bytes },
    ];
    created()[0].stats = stats(10_000);
    const first = await mesh.debug();
    expect(first).toHaveLength(2);
    const p2 = first.find((d) => d.peerId === "p_2");
    expect(p2).toMatchObject({
      state: "connecting",
      candidateType: "srflx",
      rttMs: 12,
      frameWidth: 640,
      frameHeight: 360,
      framesPerSecond: 24,
      packetsLost: 3,
      bitrateKbps: null,
    });
    expect(first.find((d) => d.peerId === "p_3")).toMatchObject({ candidateType: null, frameWidth: null, rttMs: null });
    now += 2_000;
    created()[0].stats = stats(10_000 + 125_000); // 125 kB in 2 s = 500 kbit/s
    const second = await mesh.debug();
    expect(second.find((d) => d.peerId === "p_2")?.bitrateKbps).toBe(500);
  });
});
