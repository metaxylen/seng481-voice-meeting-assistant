import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { videoBitrateForPeers } from "@/lib/rtc/cameraQuality";
import type { CameraClientMessage, PeerState } from "@/lib/rtc/contract";
import { GATHER_TIMEOUT_MS, NEGOTIATION_TIMEOUT_MS, PeerLink, type PeerLinkOptions } from "@/lib/rtc/peerLink";
import {
  asFake,
  asStream,
  createFakePeerConnection,
  fakeCameraStream,
  FakePeerConnection,
  flush,
} from "@/lib/rtc/testing/fakeRtc";

type Sent = CameraClientMessage;

function makeLink(overrides: Partial<PeerLinkOptions> = {}) {
  const sent: Sent[] = [];
  const states: PeerState[] = [];
  const streams: (MediaStream | null)[] = [];
  const logs: string[] = [];
  const link = new PeerLink({
    selfId: "p_2",
    remoteId: "p_1",
    polite: false,
    iceServers: [{ urls: "stun:example" }],
    createPeerConnection: createFakePeerConnection,
    send: (m) => {
      sent.push(m);
      return true;
    },
    onRemoteStream: (s) => streams.push(s),
    onState: (s) => states.push(s),
    setTimer: (fn, ms) => setTimeout(fn, ms),
    clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
    log: (m) => logs.push(m),
    ...overrides,
  });
  return { link, sent, states, streams, logs, pc: asFake(link.connection) };
}

const offerSdp = (sends = true, by = 900) => JSON.stringify({ by, sends, recv: true, gen: 0, n: 1 });
const answerSdp = (sends = false, by = 901) => JSON.stringify({ by, sends, recv: true, gen: 0, n: 2 });
const ice = (text: string): RTCIceCandidateInit => ({ candidate: `candidate:${text}`, sdpMid: "0", sdpMLineIndex: 0 });

beforeEach(() => FakePeerConnection.reset());
afterEach(() => vi.useRealTimers());

describe("PeerLink negotiation", () => {
  it("adding a track sends exactly one offer", async () => {
    const { link, sent, pc } = makeLink();
    await link.setLocalStream(asStream(fakeCameraStream()));
    await flush();
    expect(sent.filter((m) => m.type === "rtc_offer")).toHaveLength(1);
    expect(sent[0]).toMatchObject({ type: "rtc_offer", to: "p_1" });
    expect(pc.signalingState).toBe("have-local-offer");
  });

  it("uses the ICE servers it was given", () => {
    const { pc } = makeLink();
    expect(pc.config.iceServers).toEqual([{ urls: "stun:example" }]);
  });

  it("answers a received offer exactly once", async () => {
    const { link, sent, pc } = makeLink();
    await link.receive({ type: "rtc_offer", from: "p_1", sdp: offerSdp() });
    await flush();
    expect(sent.filter((m) => m.type === "rtc_answer")).toEqual([
      { type: "rtc_answer", to: "p_1", sdp: pc.localDescription?.sdp },
    ]);
    expect(pc.signalingState).toBe("stable");
  });

  it("ignores an answer in the wrong state without throwing", async () => {
    const { link, pc } = makeLink();
    await expect(link.receive({ type: "rtc_answer", from: "p_1", sdp: answerSdp() })).resolves.toBe(true);
    expect(pc.remoteDescription).toBeNull();
    expect(pc.signalingState).toBe("stable");
  });

  it("applies an answer to its own offer", async () => {
    const { link, pc } = makeLink();
    await link.setLocalStream(asStream(fakeCameraStream()));
    await flush();
    await link.receive({ type: "rtc_answer", from: "p_1", sdp: answerSdp() });
    expect(pc.signalingState).toBe("stable");
  });

  describe.each([
    { label: "first link polite", aId: "p_1", bId: "p_2" },
    { label: "first link impolite", aId: "p_7", bId: "p_3" },
  ])("glare ($label)", ({ aId, bId }) => {
    it("the impolite side keeps its offer, the polite side gives way, both end stable with video", async () => {
      const queueToA: Sent[] = [];
      const queueToB: Sent[] = [];
      const aStreams: (MediaStream | null)[] = [];
      const bStreams: (MediaStream | null)[] = [];
      const aPolite = Number(aId.slice(2)) < Number(bId.slice(2));
      const a = makeLink({
        selfId: aId,
        remoteId: bId,
        polite: aPolite,
        send: (m) => (queueToB.push(m), true),
        onRemoteStream: (s) => aStreams.push(s),
      });
      const b = makeLink({
        selfId: bId,
        remoteId: aId,
        polite: !aPolite,
        send: (m) => (queueToA.push(m), true),
        onRemoteStream: (s) => bStreams.push(s),
      });
      // Both cameras on in the same tick: both offer.
      await Promise.all([
        a.link.setLocalStream(asStream(fakeCameraStream())),
        b.link.setLocalStream(asStream(fakeCameraStream())),
      ]);
      await flush();
      expect(queueToB[0]?.type).toBe("rtc_offer");
      expect(queueToA[0]?.type).toBe("rtc_offer");
      for (let round = 0; round < 10 && (queueToA.length || queueToB.length); round += 1) {
        const toA = queueToA.splice(0);
        const toB = queueToB.splice(0);
        for (const m of toA) await a.link.receive(asEvent(m, bId));
        for (const m of toB) await b.link.receive(asEvent(m, aId));
        await flush();
      }
      const polite = aPolite ? a : b;
      const impolite = aPolite ? b : a;
      expect(a.pc.signalingState).toBe("stable");
      expect(b.pc.signalingState).toBe("stable");
      expect(polite.pc.rollbacks).toBeGreaterThanOrEqual(1);
      expect(impolite.pc.rollbacks).toBe(0);
      expect(aStreams.at(-1)).toBeTruthy();
      expect(bStreams.at(-1)).toBeTruthy();
    });
  });
});

describe("PeerLink glare while our own offer is still being made (review of PR #60)", () => {
  it("an offer that arrives mid-offer waits for it, then rolls back explicitly and answers", async () => {
    const { link, sent, pc } = makeLink({ selfId: "p_1", remoteId: "p_2", polite: true });
    pc.holdNextOffer = true;
    const started = link.setLocalStream(asStream(fakeCameraStream()));
    await flush();
    expect(pc.ops).toEqual(["sld:offer:start"]); // our offer is in flight
    const answered = link.receive({ type: "rtc_offer", from: "p_2", sdp: offerSdp(true, 902) });
    await flush();
    // Their offer must not touch the connection while ours is still being set.
    expect(pc.ops).toEqual(["sld:offer:start"]);
    pc.releaseOffer();
    await started;
    await expect(answered).resolves.toBe(true);
    await flush();
    expect(pc.ops).toEqual([
      "sld:offer:start",
      "sld:offer:done",
      "sld:rollback:start",
      "sld:rollback:done",
      "srd:offer:start",
      "sld:answer:start",
      "sld:answer:done",
    ]);
    expect(sent.map((m) => m.type)).toEqual(["rtc_offer", "rtc_answer"]);
    expect(pc.signalingState).toBe("stable");
  });

  it("the impolite side still ignores an offer that arrives mid-offer", async () => {
    const { link, sent, pc } = makeLink({ selfId: "p_2", remoteId: "p_1", polite: false });
    pc.holdNextOffer = true;
    const started = link.setLocalStream(asStream(fakeCameraStream()));
    await flush();
    const handled = link.receive({ type: "rtc_offer", from: "p_1", sdp: offerSdp(true, 903) });
    pc.releaseOffer();
    await started;
    await expect(handled).resolves.toBe(true);
    await flush();
    expect(pc.ops.filter((op) => op.startsWith("srd"))).toEqual([]);
    expect(pc.signalingState).toBe("have-local-offer");
    expect(sent.map((m) => m.type)).toEqual(["rtc_offer"]);
  });
});

describe("PeerLink stall check: no local ICE candidate after a negotiation", () => {
  it("reports a stalled connection once when its own gathering yields nothing in time", async () => {
    vi.useFakeTimers();
    const onStalled = vi.fn();
    const { link } = makeLink({ onStalled });
    await link.setLocalStream(asStream(fakeCameraStream()));
    await flush();
    vi.advanceTimersByTime(GATHER_TIMEOUT_MS - 1);
    expect(onStalled).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onStalled).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    expect(onStalled).toHaveBeenCalledTimes(1);
  });

  it("the answering side checks too (the polite side that rolled back is the one that stalls)", async () => {
    vi.useFakeTimers();
    const onStalled = vi.fn();
    const { link } = makeLink({ onStalled, polite: true });
    await link.receive({ type: "rtc_offer", from: "p_1", sdp: offerSdp() });
    await flush();
    vi.advanceTimersByTime(GATHER_TIMEOUT_MS);
    expect(onStalled).toHaveBeenCalledTimes(1);
  });

  it("is quiet when a candidate arrives, when gathering completes, and after close()", async () => {
    vi.useFakeTimers();
    const onStalled = vi.fn();
    const one = makeLink({ onStalled });
    await one.link.setLocalStream(asStream(fakeCameraStream()));
    await flush();
    one.pc.emitIceCandidate(ice("host 1"));
    const two = makeLink({ onStalled });
    await two.link.setLocalStream(asStream(fakeCameraStream()));
    await flush();
    two.pc.iceGatheringState = "complete";
    const three = makeLink({ onStalled });
    await three.link.setLocalStream(asStream(fakeCameraStream()));
    await flush();
    three.link.close();
    vi.advanceTimersByTime(GATHER_TIMEOUT_MS * 2);
    expect(onStalled).not.toHaveBeenCalled();
  });
});

describe("PeerLink watchdog for a connection that never starts", () => {
  /** Our offer, then their answer: both descriptions are set. */
  async function negotiate(link: PeerLink, pc: FakePeerConnection) {
    await flush();
    expect(pc.signalingState).toBe("have-local-offer");
    await link.receive({ type: "rtc_answer", from: "p_1", sdp: answerSdp(true) });
    await flush();
    expect(pc.signalingState).toBe("stable");
  }

  it("restarts ICE when the connection is still new after the timeout, then reports failed", async () => {
    vi.useFakeTimers();
    const { link, states, pc } = makeLink();
    await link.setLocalStream(asStream(fakeCameraStream()));
    await negotiate(link, pc);
    vi.advanceTimersByTime(NEGOTIATION_TIMEOUT_MS - 1);
    expect(pc.restartIceCalls).toBe(0);
    expect(states.at(-1)).toBe("connecting");
    vi.advanceTimersByTime(1);
    expect(states.at(-1)).toBe("reconnecting");
    vi.advanceTimersByTime(1_000);
    expect(pc.restartIceCalls).toBe(1);
    // Each restart renegotiates; still nothing connects.
    for (const [restarts, delay] of [[2, 2_000], [3, 4_000]] as const) {
      await negotiate(link, pc);
      vi.advanceTimersByTime(NEGOTIATION_TIMEOUT_MS + delay);
      expect(pc.restartIceCalls).toBe(restarts);
    }
    await negotiate(link, pc);
    vi.advanceTimersByTime(NEGOTIATION_TIMEOUT_MS);
    expect(states.at(-1)).toBe("failed");
    vi.advanceTimersByTime(60_000);
    expect(pc.restartIceCalls).toBe(3);
  });

  it("does nothing when the connection comes up in time, and close() clears it", async () => {
    vi.useFakeTimers();
    const { link, states, pc } = makeLink();
    await link.setLocalStream(asStream(fakeCameraStream()));
    await negotiate(link, pc);
    vi.advanceTimersByTime(NEGOTIATION_TIMEOUT_MS / 2);
    pc.setConnectionState("connected");
    vi.advanceTimersByTime(NEGOTIATION_TIMEOUT_MS * 3);
    expect(pc.restartIceCalls).toBe(0);
    expect(states.at(-1)).toBe("connected");

    const second = makeLink();
    await second.link.setLocalStream(asStream(fakeCameraStream()));
    await negotiate(second.link, second.pc);
    second.link.close();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("the answering side arms it too", async () => {
    vi.useFakeTimers();
    const { link, states, pc } = makeLink();
    await link.receive({ type: "rtc_offer", from: "p_1", sdp: offerSdp() });
    await flush();
    vi.advanceTimersByTime(NEGOTIATION_TIMEOUT_MS + 1_000);
    expect(states.at(-1)).toBe("reconnecting");
    expect(pc.restartIceCalls).toBe(1);
  });
});

function asEvent(m: Sent, from: string) {
  if (m.type === "rtc_ice") return { type: "rtc_ice" as const, from, candidate: m.candidate };
  if (m.type === "camera") throw new Error("not a signaling message");
  return { type: m.type, from, sdp: m.sdp };
}

describe("PeerLink ICE candidates", () => {
  it("queues candidates that arrive before the remote description and adds them in order after it", async () => {
    const { link, pc } = makeLink();
    await link.receive({ type: "rtc_ice", from: "p_1", candidate: ice("1") });
    await link.receive({ type: "rtc_ice", from: "p_1", candidate: ice("2") });
    expect(pc.addedCandidates).toEqual([]);
    await link.receive({ type: "rtc_offer", from: "p_1", sdp: offerSdp() });
    await flush();
    expect(pc.addedCandidates).toEqual([ice("1"), ice("2")]);
    await link.receive({ type: "rtc_ice", from: "p_1", candidate: ice("3") });
    expect(pc.addedCandidates).toEqual([ice("1"), ice("2"), ice("3")]);
  });

  it("drops candidates of an ignored offer without an error", async () => {
    const { link, pc, logs } = makeLink({ polite: false });
    await link.setLocalStream(asStream(fakeCameraStream()));
    await flush(); // our own offer is out: a remote offer now collides
    await link.receive({ type: "rtc_offer", from: "p_1", sdp: offerSdp() });
    await link.receive({ type: "rtc_ice", from: "p_1", candidate: ice("of-ignored-offer") });
    expect(pc.signalingState).toBe("have-local-offer");
    expect(pc.addedCandidates).toEqual([]);
    expect(logs).toEqual([]);
  });

  it("logs a failing candidate once and never throws", async () => {
    const { link, logs } = makeLink();
    await link.receive({ type: "rtc_offer", from: "p_1", sdp: offerSdp() });
    await expect(link.receive({ type: "rtc_ice", from: "p_1", candidate: ice("bad 1") })).resolves.toBe(true);
    await link.receive({ type: "rtc_ice", from: "p_1", candidate: ice("bad 2") });
    expect(logs).toHaveLength(1);
  });

  it("ignores candidates after close", async () => {
    const { link, pc } = makeLink();
    await link.receive({ type: "rtc_offer", from: "p_1", sdp: offerSdp() });
    link.close();
    await expect(link.receive({ type: "rtc_ice", from: "p_1", candidate: ice("late") })).resolves.toBe(true);
    expect(pc.addedCandidates).toEqual([]);
  });

  it("sends rtc_ice for a local candidate and nothing for the null end marker", () => {
    const { sent, pc } = makeLink();
    pc.emitIceCandidate(ice("local"));
    pc.emitIceCandidate(null);
    expect(sent).toEqual([{ type: "rtc_ice", to: "p_1", candidate: ice("local") }]);
  });
});

describe("PeerLink media", () => {
  it("reports exactly one stream for a remote track and null when it is removed", async () => {
    const { link, streams, pc } = makeLink();
    await link.receive({ type: "rtc_offer", from: "p_1", sdp: offerSdp(true) });
    await flush();
    expect(streams).toEqual([asStream(pc.remoteStream)]);
    await link.receive({ type: "rtc_offer", from: "p_1", sdp: offerSdp(false) });
    await flush();
    expect(streams).toEqual([asStream(pc.remoteStream), null]);
  });

  it("builds its own stream when the track event has none", async () => {
    const { link, streams, pc } = makeLink({ createStream: () => asStream(fakeCameraStream()) });
    pc.noStreamsInTrackEvent = true;
    await link.receive({ type: "rtc_offer", from: "p_1", sdp: offerSdp(true) });
    expect(streams).toHaveLength(1);
    expect(streams[0]).not.toBeNull();
  });

  it("reports null when the remote video track ends", async () => {
    const { link, streams, pc } = makeLink();
    await link.receive({ type: "rtc_offer", from: "p_1", sdp: offerSdp(true) });
    pc.transceivers[0].receiver.track.end();
    expect(streams.at(-1)).toBeNull();
  });

  it("stops and drops an audio track instead of forwarding it", async () => {
    const { streams, pc } = makeLink();
    const { FakeTrack, FakeStream } = await import("@/lib/rtc/testing/fakeRtc");
    const audio = new FakeTrack("audio");
    pc.ontrack?.({ track: audio, streams: [new FakeStream([audio])], transceiver: pc.transceivers[0] });
    expect(audio.stopCalls).toBe(1);
    expect(streams).toEqual([]);
  });

  it("adds the video track once; a second call with the same stream changes nothing", async () => {
    const { link, pc, sent } = makeLink();
    const stream = asStream(fakeCameraStream());
    await link.setLocalStream(stream);
    await link.setLocalStream(stream);
    await flush();
    expect(pc.getSenders()).toHaveLength(1);
    expect(sent.filter((m) => m.type === "rtc_offer")).toHaveLength(1);
  });

  it("sets the bitrate cap for the number of connections and maintain-framerate", async () => {
    const { link, pc } = makeLink();
    await link.setLocalStream(asStream(fakeCameraStream()));
    const parameters = pc.getSenders()[0].parameters;
    expect(parameters.encodings[0].maxBitrate).toBe(videoBitrateForPeers(1));
    expect(parameters.degradationPreference).toBe("maintain-framerate");
  });

  it("lowers the cap when more connections send, and refreshBitrate applies it", async () => {
    let peers = 1;
    const { link, pc } = makeLink({ peerCount: () => peers });
    await link.setLocalStream(asStream(fakeCameraStream()));
    expect(pc.getSenders()[0].parameters.encodings[0].maxBitrate).toBe(videoBitrateForPeers(1));
    peers = 3;
    await link.refreshBitrate();
    expect(pc.getSenders()[0].parameters.encodings[0].maxBitrate).toBe(videoBitrateForPeers(3));
  });

  it("does not throw when the browser refuses the parameters", async () => {
    const { link, pc } = makeLink();
    pc.addTransceiver("video", { direction: "recvonly" });
    pc.getSenders()[0].refuseParameters = true;
    await expect(link.setLocalStream(asStream(fakeCameraStream()))).resolves.toBeUndefined();
    expect(pc.getSenders()[0].setParametersCalls).toBe(1);
  });

  it("setLocalStream(null) keeps the line receivable and stops no track", async () => {
    const { link, pc } = makeLink();
    const camera = fakeCameraStream();
    await link.setLocalStream(asStream(camera));
    await link.setLocalStream(null);
    const [transceiver] = pc.getTransceivers();
    expect(transceiver.sender.track).toBeNull();
    expect(transceiver.direction).toBe("recvonly");
    expect(camera.getVideoTracks()[0].stopCalls).toBe(0);
    // On again: the same sender gets the track back.
    await link.setLocalStream(asStream(camera));
    expect(pc.getSenders()).toHaveLength(1);
    expect(transceiver.direction).toBe("sendrecv");
  });

  it("a receive-only link offers a recvonly video line and adds no track", async () => {
    const { pc, sent } = makeLink({ receiveOnly: true, polite: true });
    await flush();
    expect(pc.getTransceivers().map((t) => t.direction)).toEqual(["recvonly"]);
    expect(pc.getSenders()[0].track).toBeNull();
    expect(sent.map((m) => m.type)).toEqual(["rtc_offer"]);
  });
});

describe("PeerLink connection state and recovery", () => {
  it("starts connecting and reports connected", () => {
    const { states, pc } = makeLink();
    expect(states).toEqual(["connecting"]);
    pc.setConnectionState("connected");
    expect(states).toEqual(["connecting", "connected"]);
  });

  it("waits 4 s after disconnected and recovers without a restart when it reconnects", () => {
    vi.useFakeTimers();
    const { states, pc } = makeLink();
    pc.setConnectionState("connected");
    pc.setConnectionState("disconnected");
    expect(states.at(-1)).toBe("reconnecting");
    vi.advanceTimersByTime(3_000);
    pc.setConnectionState("connected");
    vi.advanceTimersByTime(5_000);
    expect(pc.restartIceCalls).toBe(0);
    expect(states.at(-1)).toBe("connected");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("restarts ICE after 4 s of disconnected", () => {
    vi.useFakeTimers();
    const { pc } = makeLink();
    pc.setConnectionState("connected");
    pc.setConnectionState("disconnected");
    vi.advanceTimersByTime(3_999);
    expect(pc.restartIceCalls).toBe(0);
    vi.advanceTimersByTime(1 + 1_000);
    expect(pc.restartIceCalls).toBe(1);
  });

  it("on failed restarts after 1 s, 2 s and 4 s, then reports failed", () => {
    vi.useFakeTimers();
    const { states, pc } = makeLink();
    pc.setConnectionState("failed");
    expect(states.at(-1)).toBe("reconnecting");
    vi.advanceTimersByTime(999);
    expect(pc.restartIceCalls).toBe(0);
    vi.advanceTimersByTime(1);
    expect(pc.restartIceCalls).toBe(1);
    pc.setConnectionState("failed");
    vi.advanceTimersByTime(1_999);
    expect(pc.restartIceCalls).toBe(1);
    vi.advanceTimersByTime(1);
    expect(pc.restartIceCalls).toBe(2);
    pc.setConnectionState("failed");
    vi.advanceTimersByTime(4_000);
    expect(pc.restartIceCalls).toBe(3);
    pc.setConnectionState("failed");
    expect(states.at(-1)).toBe("failed");
    vi.advanceTimersByTime(60_000);
    expect(pc.restartIceCalls).toBe(3);
  });

  it("retry() starts over, and a success resets the counter", () => {
    vi.useFakeTimers();
    const { link, states, pc } = makeLink();
    for (const wait of [1_000, 2_000, 4_000]) {
      pc.setConnectionState("failed");
      vi.advanceTimersByTime(wait);
    }
    pc.setConnectionState("failed");
    expect(states.at(-1)).toBe("failed");
    link.retry();
    expect(pc.restartIceCalls).toBe(4);
    expect(states.at(-1)).toBe("reconnecting");
    pc.setConnectionState("connected");
    pc.setConnectionState("failed");
    vi.advanceTimersByTime(1_000);
    expect(pc.restartIceCalls).toBe(5);
  });

  it("close() clears every timer, removes the handlers and sends nothing afterwards", async () => {
    vi.useFakeTimers();
    const { link, sent, states, pc } = makeLink();
    pc.setConnectionState("disconnected");
    pc.setConnectionState("failed");
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    const sentBefore = sent.length;
    const statesBefore = states.length;
    link.close();
    expect(vi.getTimerCount()).toBe(0);
    expect(pc.closed).toBe(true);
    expect(pc.onicecandidate).toBeNull();
    expect(pc.ontrack).toBeNull();
    expect(pc.onnegotiationneeded).toBeNull();
    expect(pc.onconnectionstatechange).toBeNull();
    expect(pc.oniceconnectionstatechange).toBeNull();
    await link.setLocalStream(asStream(fakeCameraStream()));
    await link.receive({ type: "rtc_offer", from: "p_1", sdp: offerSdp() });
    link.retry();
    link.close();
    expect(sent).toHaveLength(sentBefore);
    expect(states).toHaveLength(statesBefore);
  });
});
