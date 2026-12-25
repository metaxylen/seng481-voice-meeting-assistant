// Live voice (one audio line to every other speaker). Separate from the camera mesh: its own
// RTCPeerConnections, signaled with `channel: "voice"`. The smaller participant id always offers,
// so two offers never collide; the other side answers. The line is created at join time and
// stays open: the microphone is plugged in and out with replaceTrack, no renegotiation.
import type { CameraClientMessage, PeerState, RtcServerEvent } from "@/lib/rtc/contract";
import { fingerprintOf, makesOffer, micTrackToSend, voicePeers } from "@/lib/rtc/voice";

export const VOICE_PENDING_OFFER_MS = 5_000;
/** A line still not connected this long after it started is replaced. */
export const VOICE_CONNECT_TIMEOUT_MS = 10_000;
const REBUILD_DELAYS_MS = [1_000, 2_000, 4_000, 8_000, 15_000] as const;
const DISCONNECT_GRACE_MS = 4_000;

type Signal = Extract<RtcServerEvent, { type: "rtc_offer" | "rtc_answer" | "rtc_ice" }>;

export type VoiceMeshOptions = {
  selfId: string;
  send: (message: CameraClientMessage) => boolean;
  iceServers: RTCIceServer[];
  createPeerConnection: (config: RTCConfiguration) => RTCPeerConnection;
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (handle: unknown) => void;
  now?: () => number;
  createStream?: () => MediaStream;
  log?: (message: string) => void;
};

export type VoiceSnapshot = {
  remoteStreams: ReadonlyMap<string, MediaStream>;
  peerStates: ReadonlyMap<string, PeerState>;
};

export type VoiceDebug = {
  peerId: string;
  state: PeerState;
  /** Inbound audio of this person: packets and level (0 to 1) from getStats. */
  packetsReceived: number | null;
  audioLevel: number | null;
  totalAudioEnergy: number | null;
  /** Outbound audio to this person. */
  packetsSent: number | null;
};

export type VoiceMeshCore = {
  setMicStream(stream: MediaStream | null): void;
  setRoster(participantIds: readonly string[]): void;
  handleEvent(event: RtcServerEvent): void;
  debug(): Promise<VoiceDebug[]>;
  close(): void;
  getSnapshot(): VoiceSnapshot;
  subscribe(listener: () => void): () => void;
};

export const EMPTY_VOICE_SNAPSHOT: VoiceSnapshot = { remoteStreams: new Map(), peerStates: new Map() };

type LinkOptions = {
  remoteId: string;
  offerer: boolean;
  mesh: VoiceMeshOptions;
  getTrack: () => MediaStreamTrack | null;
  onStream: (stream: MediaStream) => void;
  onState: (state: PeerState) => void;
  onTrouble: () => void;
};

/** One audio connection to one person. */
class VoiceLink {
  readonly pc: RTCPeerConnection;
  closed = false;
  state: PeerState = "connecting";
  private sender: RTCRtpSender | null = null;
  private pendingIce: RTCIceCandidateInit[] = [];
  private lastFingerprint: string | null = null;
  private timer: unknown = null;
  private chain: Promise<unknown> = Promise.resolve();
  private ownStream: MediaStream | null = null;

  constructor(private readonly o: LinkOptions) {
    const { mesh, remoteId, offerer } = o;
    const pc = mesh.createPeerConnection({ iceServers: mesh.iceServers });
    this.pc = pc;
    pc.onicecandidate = (event) => {
      if (!event.candidate || this.closed) return;
      mesh.send({ type: "rtc_ice", to: remoteId, candidate: event.candidate.toJSON(), channel: "voice" });
    };
    pc.ontrack = (event) => {
      if (this.closed || event.track.kind !== "audio") return;
      let stream = event.streams[0];
      if (!stream) {
        this.ownStream ??= (mesh.createStream ?? (() => new MediaStream()))();
        stream = this.ownStream;
        if (!stream.getTracks().includes(event.track)) stream.addTrack(event.track);
      }
      o.onStream(stream);
    };
    pc.onconnectionstatechange = () => this.onConnection();
    if (offerer) {
      const transceiver = pc.addTransceiver("audio", { direction: "sendrecv" });
      this.sender = transceiver.sender;
      void this.sender.replaceTrack(o.getTrack()).catch(() => {});
      pc.onnegotiationneeded = () => void this.enqueue(() => this.makeOffer());
      this.timer = mesh.setTimer(() => this.onTimeout(), VOICE_CONNECT_TIMEOUT_MS);
    }
  }

  /** Plug the microphone in (a track) or out (null). The line itself stays. */
  setTrack(track: MediaStreamTrack | null): void {
    if (this.closed || !this.sender) return;
    void this.enqueue(async () => {
      if (!this.closed && this.sender && this.sender.track !== track) await this.sender.replaceTrack(track);
    }).catch(() => {});
  }

  receive(signal: Signal): Promise<boolean> {
    if (this.closed) return Promise.resolve(true);
    return this.enqueue(() => this.handle(signal));
  }

  /** The fingerprint of the last offer we answered (a new one means they rebuilt). */
  get remoteFingerprint(): string | null {
    return this.lastFingerprint;
  }

  stats(): Promise<RTCStatsReport> | null {
    return this.closed ? null : this.pc.getStats();
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.timer !== null) this.o.mesh.clearTimer(this.timer);
    this.timer = null;
    const pc = this.pc;
    pc.onicecandidate = null;
    pc.ontrack = null;
    pc.onnegotiationneeded = null;
    pc.onconnectionstatechange = null;
    try {
      pc.close();
    } catch {
      // Already closing: nothing to do.
    }
  }

  private async makeOffer(): Promise<void> {
    if (this.closed || this.pc.signalingState !== "stable") return;
    try {
      await this.pc.setLocalDescription();
      const local = this.pc.localDescription;
      if (!this.closed && local?.type === "offer") {
        this.o.mesh.send({ type: "rtc_offer", to: this.o.remoteId, sdp: local.sdp, channel: "voice" });
      }
    } catch (err) {
      this.log(`voice offer to ${this.o.remoteId} failed: ${describe(err)}`);
    }
  }

  private async handle(signal: Signal): Promise<boolean> {
    const pc = this.pc;
    if (this.closed) return true;
    if (signal.type === "rtc_ice") {
      if (!pc.remoteDescription) this.pendingIce.push(signal.candidate);
      else await this.addIce(signal.candidate);
      return true;
    }
    if (signal.type === "rtc_answer") {
      if (!this.o.offerer || pc.signalingState !== "have-local-offer") return true;
      try {
        await pc.setRemoteDescription({ type: "answer", sdp: signal.sdp });
        await this.flushIce();
      } catch (err) {
        this.log(`voice answer from ${this.o.remoteId} failed: ${describe(err)}`);
      }
      return true;
    }
    // An offer. Only the answering side takes one.
    if (this.o.offerer) return true;
    try {
      await pc.setRemoteDescription({ type: "offer", sdp: signal.sdp });
      this.lastFingerprint = fingerprintOf(signal.sdp);
      const transceiver = pc.getTransceivers().find((t) => t.receiver.track.kind === "audio");
      if (transceiver) {
        this.sender = transceiver.sender;
        transceiver.direction = "sendrecv";
        await transceiver.sender.replaceTrack(this.o.getTrack());
      }
      await this.flushIce();
      await pc.setLocalDescription();
      const local = pc.localDescription;
      if (!this.closed && local?.type === "answer") {
        this.o.mesh.send({ type: "rtc_answer", to: this.o.remoteId, sdp: local.sdp, channel: "voice" });
      }
      return true;
    } catch (err) {
      if (this.closed) return true;
      this.log(`voice offer from ${this.o.remoteId} failed: ${describe(err)}`);
      return false;
    }
  }

  private async addIce(candidate: RTCIceCandidateInit): Promise<void> {
    try {
      await this.pc.addIceCandidate(candidate);
    } catch {
      // A candidate of an offer we replaced: harmless.
    }
  }

  private async flushIce(): Promise<void> {
    const queued = this.pendingIce;
    this.pendingIce = [];
    for (const candidate of queued) await this.addIce(candidate);
  }

  private onConnection(): void {
    if (this.closed) return;
    const { mesh } = this.o;
    switch (this.pc.connectionState) {
      case "connected":
        if (this.timer !== null) mesh.clearTimer(this.timer);
        this.timer = null;
        this.set("connected");
        break;
      case "disconnected":
        this.set("reconnecting");
        if (this.timer === null) this.timer = mesh.setTimer(() => this.onTimeout(), DISCONNECT_GRACE_MS);
        break;
      case "failed":
        this.set("failed");
        this.o.onTrouble();
        break;
      default:
        break;
    }
  }

  private onTimeout(): void {
    this.timer = null;
    if (this.closed || this.pc.connectionState === "connected") return;
    this.o.onTrouble();
  }

  private set(state: PeerState): void {
    if (this.state === state) return;
    this.state = state;
    this.o.onState(state);
  }

  private log(message: string): void {
    (this.o.mesh.log ?? ((m: string) => console.warn(`[voice] ${m}`)))(message);
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.chain.then(fn, fn);
    this.chain = run.catch(() => undefined);
    return run;
  }
}

export function createVoiceMesh(options: VoiceMeshOptions): VoiceMeshCore {
  const { selfId } = options;
  const now = options.now ?? Date.now;
  const links = new Map<string, VoiceLink>();
  const pending = new Map<string, { at: number; events: Signal[] }>();
  const rebuilds = new Map<string, number>();
  const listeners = new Set<() => void>();
  let snapshot: VoiceSnapshot = EMPTY_VOICE_SNAPSHOT;
  let peers: string[] = [];
  let track: MediaStreamTrack | null = null;
  let closed = false;

  const publish = (next: VoiceSnapshot) => {
    snapshot = next;
    for (const listener of [...listeners]) listener();
  };
  const setStream = (id: string, stream: MediaStream | null) => {
    if ((snapshot.remoteStreams.get(id) ?? null) === stream) return;
    const next = new Map(snapshot.remoteStreams);
    if (stream) next.set(id, stream);
    else next.delete(id);
    publish({ ...snapshot, remoteStreams: next });
  };
  const setState = (id: string, state: PeerState | null) => {
    if ((snapshot.peerStates.get(id) ?? null) === state) return;
    const next = new Map(snapshot.peerStates);
    if (state) next.set(id, state);
    else next.delete(id);
    publish({ ...snapshot, peerStates: next });
  };

  function createLink(id: string): VoiceLink {
    let self: VoiceLink | null = null;
    const current = () => self !== null && links.get(id) === self;
    const link = new VoiceLink({
      remoteId: id,
      offerer: makesOffer(selfId, id),
      mesh: options,
      getTrack: () => track,
      onStream: (stream) => {
        if (current()) setStream(id, stream);
      },
      onState: (state) => {
        if (!current()) return;
        if (state === "connected") rebuilds.delete(id);
        setState(id, state);
      },
      onTrouble: () => {
        if (current()) scheduleRebuild(id);
      },
    });
    self = link;
    links.set(id, link);
    setState(id, "connecting");
    return link;
  }

  function closeLink(id: string): void {
    const link = links.get(id);
    if (!link) return;
    links.delete(id);
    link.close();
    setStream(id, null);
    setState(id, null);
  }

  /** The connection to one person is dead: replace it after a growing pause. */
  function scheduleRebuild(id: string): void {
    const used = rebuilds.get(id) ?? 0;
    if (closed || used >= REBUILD_DELAYS_MS.length) return;
    rebuilds.set(id, used + 1);
    const broken = links.get(id);
    options.setTimer(() => {
      if (closed || links.get(id) !== broken || !peers.includes(id)) return;
      closeLink(id);
      createLink(id);
    }, REBUILD_DELAYS_MS[used]);
  }

  function deliver(id: string, link: VoiceLink, signal: Signal): void {
    void link.receive(signal).then((applied) => {
      if (applied || signal.type !== "rtc_offer" || closed || links.get(id) !== link) return;
      // An offer the old connection cannot take: start a fresh one and apply the offer there.
      closeLink(id);
      void createLink(id).receive(signal);
    });
  }

  function acceptPending(): void {
    for (const [id, waiting] of [...pending]) {
      if (now() - waiting.at > VOICE_PENDING_OFFER_MS) pending.delete(id);
      else if (peers.includes(id) && !links.has(id)) {
        pending.delete(id);
        const link = createLink(id);
        for (const signal of waiting.events) deliver(id, link, signal);
      }
    }
  }

  function reconcile(): void {
    if (closed) return;
    for (const id of [...links.keys()]) if (!peers.includes(id)) closeLink(id);
    acceptPending(); // a waiting offer gets its link first, with the offer applied
    for (const id of peers) if (!links.has(id)) createLink(id);
  }

  return {
    setMicStream(stream) {
      if (closed) return;
      track = micTrackToSend(stream);
      for (const link of links.values()) link.setTrack(track);
    },

    setRoster(participantIds) {
      if (closed) return;
      peers = voicePeers(selfId, participantIds);
      reconcile();
    },

    handleEvent(event) {
      if (closed) return;
      if (event.type === "rtc_close") {
        pending.delete(event.participant_id);
        rebuilds.delete(event.participant_id);
        closeLink(event.participant_id);
        if (peers.includes(event.participant_id)) reconcile(); // a rejoin keeps its id: link again
        return;
      }
      if (event.type === "camera_limit" || !isSignal(event) || event.channel !== "voice") return;
      const id = event.from;
      if (id === selfId) return;
      let link = links.get(id);
      // The other side made a new connection (new fingerprint): ours must be new too.
      if (link && event.type === "rtc_offer" && !link.closed) {
        const fingerprint = fingerprintOf(event.sdp);
        if (link.remoteFingerprint && fingerprint && fingerprint !== link.remoteFingerprint) {
          closeLink(id);
          link = undefined;
        }
      }
      if (!link && peers.includes(id)) link = createLink(id);
      if (link) {
        deliver(id, link, event);
        return;
      }
      const waiting = pending.get(id);
      if (event.type === "rtc_offer") pending.set(id, { at: now(), events: [event] });
      else if (waiting && waiting.events.length < 50) waiting.events.push(event);
    },

    async debug() {
      const result: VoiceDebug[] = [];
      for (const [id, link] of [...links]) {
        let report: RTCStatsReport | null = null;
        try {
          const pendingReport = link.stats();
          report = pendingReport ? await pendingReport : null;
        } catch {
          report = null;
        }
        let inbound: Record<string, unknown> | undefined;
        let outbound: Record<string, unknown> | undefined;
        report?.forEach((stat: Record<string, unknown>) => {
          const kind = stat.kind ?? stat.mediaType;
          if (kind !== "audio") return;
          if (stat.type === "inbound-rtp") inbound = stat;
          if (stat.type === "outbound-rtp") outbound = stat;
        });
        result.push({
          peerId: id,
          state: link.state,
          packetsReceived: num(inbound?.packetsReceived),
          audioLevel: num(inbound?.audioLevel),
          totalAudioEnergy: num(inbound?.totalAudioEnergy),
          packetsSent: num(outbound?.packetsSent),
        });
      }
      return result;
    },

    close() {
      if (closed) return;
      for (const id of [...links.keys()]) closeLink(id);
      closed = true;
      pending.clear();
      listeners.clear();
      track = null;
    },

    getSnapshot: () => snapshot,

    subscribe(listener) {
      if (closed) return () => {};
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

function isSignal(event: RtcServerEvent): event is Signal {
  return event.type === "rtc_offer" || event.type === "rtc_answer" || event.type === "rtc_ice";
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function describe(err: unknown): string {
  if (err instanceof Error || err instanceof DOMException) return `${err.name}: ${err.message}`;
  return String(err);
}
