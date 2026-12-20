// Test-only fakes for RTCPeerConnection and MediaStream (T-49). Never imported by app code.
//
// The fake keeps one video transceiver and models just enough of offer/answer to test perfect
// negotiation: an SDP here is JSON saying who made it, whether that side sends video and the ICE
// generation. Two fakes wired through a mesh negotiate with each other like two browsers would.

let nextId = 1;

export class FakeTrack {
  readonly id = `track-${nextId++}`;
  readonly kind: "audio" | "video";
  readyState: "live" | "ended" = "live";
  stopCalls = 0;
  onended: (() => void) | null = null;

  constructor(kind: "audio" | "video" = "video") {
    this.kind = kind;
  }

  stop(): void {
    this.stopCalls += 1;
    this.readyState = "ended";
  }

  /** What the browser does when the remote side stops the track for good. */
  end(): void {
    this.readyState = "ended";
    this.onended?.();
  }
}

export class FakeStream {
  readonly id = `stream-${nextId++}`;
  private tracks: FakeTrack[];
  onremovetrack: ((event: { track: FakeTrack }) => void) | null = null;
  onaddtrack: ((event: { track: FakeTrack }) => void) | null = null;

  constructor(tracks: FakeTrack[] = []) {
    this.tracks = [...tracks];
  }

  getTracks(): FakeTrack[] {
    return [...this.tracks];
  }
  getVideoTracks(): FakeTrack[] {
    return this.tracks.filter((t) => t.kind === "video");
  }
  getAudioTracks(): FakeTrack[] {
    return this.tracks.filter((t) => t.kind === "audio");
  }
  addTrack(track: FakeTrack): void {
    if (!this.tracks.includes(track)) this.tracks.push(track);
  }
  removeTrack(track: FakeTrack): void {
    this.tracks = this.tracks.filter((t) => t !== track);
  }
  /** Browser-side removal of a remote track: removes it and fires `removetrack`. */
  remoteRemove(track: FakeTrack): void {
    this.removeTrack(track);
    this.onremovetrack?.({ track });
  }
}

export const asStream = (s: FakeStream) => s as unknown as MediaStream;

/** A camera-like stream with one live video track (and optionally an audio track). */
export function fakeCameraStream(withAudio = false): FakeStream {
  const tracks = [new FakeTrack("video")];
  if (withAudio) tracks.push(new FakeTrack("audio"));
  return new FakeStream(tracks);
}

type Direction = "sendrecv" | "sendonly" | "recvonly" | "inactive";

export class FakeSender {
  track: FakeTrack | null;
  parameters: { encodings: Record<string, unknown>[]; degradationPreference?: string } = { encodings: [{}] };
  refuseParameters = false;
  setParametersCalls = 0;
  replaceTrackCalls: (FakeTrack | null)[] = [];

  constructor(track: FakeTrack | null) {
    this.track = track;
  }
  getParameters() {
    return { ...this.parameters, encodings: this.parameters.encodings.map((e) => ({ ...e })) };
  }
  async setParameters(parameters: { encodings: Record<string, unknown>[]; degradationPreference?: string }) {
    this.setParametersCalls += 1;
    if (this.refuseParameters) throw new DOMException("not supported", "InvalidModificationError");
    this.parameters = parameters;
  }
  async replaceTrack(track: FakeTrack | null) {
    this.replaceTrackCalls.push(track);
    this.track = track;
  }
}

export class FakeTransceiver {
  readonly kind = "video";
  private dir: Direction;
  currentDirection: Direction | null = null;
  readonly sender: FakeSender;
  readonly receiver: { track: FakeTrack };
  private readonly owner: FakePeerConnection;

  constructor(owner: FakePeerConnection, direction: Direction, sender: FakeSender) {
    this.owner = owner;
    this.dir = direction;
    this.sender = sender;
    this.receiver = { track: new FakeTrack("video") };
  }
  get direction(): Direction {
    return this.dir;
  }
  set direction(value: Direction) {
    if (value === this.dir) return;
    this.dir = value;
    this.owner.needNegotiation();
  }
}

type Desc = { type: "offer" | "answer" | "rollback"; sdp?: string };
type SdpBody = { by: number; sends: boolean; recv: boolean; gen: number; n: number };

export type FakeStatsReport = Record<string, unknown> & { id: string; type: string };

export class FakePeerConnection {
  static created: FakePeerConnection[] = [];

  readonly id = nextId++;
  readonly config: RTCConfiguration;
  signalingState: "stable" | "have-local-offer" | "have-remote-offer" | "closed" = "stable";
  connectionState: RTCPeerConnectionState = "new";
  iceConnectionState: RTCIceConnectionState = "new";
  /** The fake never gathers by itself: tests emit candidates or set "complete" by hand. */
  iceGatheringState: RTCIceGatheringState = "new";
  localDescription: { type: "offer" | "answer"; sdp: string } | null = null;
  remoteDescription: { type: "offer" | "answer"; sdp: string } | null = null;
  closed = false;

  onnegotiationneeded: (() => void) | null = null;
  onicecandidate: ((event: { candidate: { toJSON(): RTCIceCandidateInit } | null }) => void) | null = null;
  ontrack: ((event: { track: FakeTrack; streams: FakeStream[]; transceiver: FakeTransceiver }) => void) | null =
    null;
  oniceconnectionstatechange: (() => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;
  onsignalingstatechange: (() => void) | null = null;

  transceivers: FakeTransceiver[] = [];
  addedCandidates: RTCIceCandidateInit[] = [];
  /** Candidates whose `candidate` text contains this word make addIceCandidate throw. */
  failCandidateWord = "bad";
  restartIceCalls = 0;
  rollbacks = 0;
  offersMade = 0;
  answersMade = 0;
  stats: FakeStatsReport[] = [];
  /** Remote stream the browser built for the far side's track (event.streams[0]). */
  readonly remoteStream = new FakeStream();
  /** Make the next remote offers fail to apply (like a changed DTLS fingerprint does). */
  rejectRemoteOffers = 0;
  /** Leave event.streams empty in ontrack (some browsers do with addTransceiver). */
  noStreamsInTrackEvent = false;
  /** Every description call in order, "start" and "done" (for example "sld:offer:start"). */
  ops: string[] = [];
  /** Hold the next local offer inside setLocalDescription until `releaseOffer()`. */
  holdNextOffer = false;
  private releaseHeldOffer: (() => void) | null = null;
  private remoteSending = false;
  private negotiationPending = false;
  private iceGeneration = 0;

  constructor(config: RTCConfiguration = {}) {
    this.config = config;
    FakePeerConnection.created.push(this);
  }

  static reset(): void {
    FakePeerConnection.created = [];
  }

  // --- the parts of the real API the engine uses ---

  addTrack(track: FakeTrack): FakeSender {
    // Like the browser: reuse a transceiver that never sent, else add one.
    const reusable = this.transceivers.find((t) => t.sender.track === null && t.sender.replaceTrackCalls.length === 0);
    if (reusable) {
      reusable.sender.track = track;
      reusable.direction = reusable.direction === "recvonly" || reusable.direction === "inactive" ? "sendrecv" : reusable.direction;
      this.needNegotiation();
      return reusable.sender;
    }
    const transceiver = new FakeTransceiver(this, "sendrecv", new FakeSender(track));
    this.transceivers.push(transceiver);
    this.needNegotiation();
    return transceiver.sender;
  }

  addTransceiver(kind: string, init: { direction?: Direction } = {}): FakeTransceiver {
    if (kind !== "video") throw new Error("the fake only models video");
    const transceiver = new FakeTransceiver(this, init.direction ?? "sendrecv", new FakeSender(null));
    this.transceivers.push(transceiver);
    this.needNegotiation();
    return transceiver;
  }

  getTransceivers(): FakeTransceiver[] {
    return [...this.transceivers];
  }

  getSenders(): FakeSender[] {
    return this.transceivers.map((t) => t.sender);
  }

  async setLocalDescription(desc?: Desc): Promise<void> {
    this.assertOpen();
    const kind = desc?.type === "rollback" ? "rollback" : this.signalingState === "have-remote-offer" ? "answer" : "offer";
    this.ops.push(`sld:${kind}:start`);
    await Promise.resolve();
    if (kind === "offer" && this.holdNextOffer) {
      this.holdNextOffer = false;
      await new Promise<void>((resolve) => (this.releaseHeldOffer = resolve));
    }
    this.assertOpen();
    this.ops.push(`sld:${kind}:done`);
    if (kind === "rollback") {
      this.rollback();
      return;
    }
    if (kind === "answer") {
      this.answersMade += 1;
      this.localDescription = { type: "answer", sdp: this.sdp() };
      this.setSignaling("stable");
      this.applyDirections();
      return;
    }
    this.offersMade += 1;
    this.localDescription = { type: "offer", sdp: this.sdp() };
    this.setSignaling("have-local-offer");
  }

  /** Let a held local offer finish (see `holdNextOffer`). */
  releaseOffer(): void {
    this.releaseHeldOffer?.();
    this.releaseHeldOffer = null;
  }

  async setRemoteDescription(desc: Desc): Promise<void> {
    this.assertOpen();
    this.ops.push(`srd:${desc.type}:start`);
    await Promise.resolve();
    this.assertOpen();
    if (desc.type === "rollback") {
      this.rollback();
      return;
    }
    const body = JSON.parse(desc.sdp ?? "") as SdpBody;
    if (desc.type === "answer") {
      if (this.signalingState !== "have-local-offer") {
        throw new DOMException(`answer in ${this.signalingState}`, "InvalidStateError");
      }
      this.remoteDescription = { type: "answer", sdp: desc.sdp ?? "" };
      this.setSignaling("stable");
      this.applyDirections();
      this.applyRemoteSending(body.sends);
      return;
    }
    if (this.rejectRemoteOffers > 0) {
      this.rejectRemoteOffers -= 1;
      throw new DOMException("cannot apply this offer", "InvalidAccessError");
    }
    if (this.signalingState === "have-local-offer") this.rollback(); // implicit rollback
    if (this.transceivers.length === 0) {
      this.transceivers.push(new FakeTransceiver(this, "recvonly", new FakeSender(null)));
    }
    this.remoteDescription = { type: "offer", sdp: desc.sdp ?? "" };
    this.setSignaling("have-remote-offer");
    this.applyRemoteSending(body.sends);
  }

  async addIceCandidate(candidate: RTCIceCandidateInit): Promise<void> {
    this.assertOpen();
    if (!this.remoteDescription) throw new DOMException("no remote description", "InvalidStateError");
    if (candidate.candidate?.includes(this.failCandidateWord)) {
      throw new DOMException("bad candidate", "OperationError");
    }
    this.addedCandidates.push(candidate);
  }

  restartIce(): void {
    this.restartIceCalls += 1;
    this.iceGeneration += 1;
    this.needNegotiation();
  }

  async getStats(): Promise<Map<string, FakeStatsReport>> {
    return new Map(this.stats.map((report) => [report.id, report]));
  }

  close(): void {
    this.closed = true;
    this.signalingState = "closed";
    this.connectionState = "closed";
    this.iceConnectionState = "closed";
  }

  // --- test controls ---

  /** Fire `negotiationneeded` by hand. */
  fireNegotiationNeeded(): void {
    this.onnegotiationneeded?.();
  }

  emitIceCandidate(candidate: RTCIceCandidateInit | null): void {
    this.onicecandidate?.({ candidate: candidate ? { toJSON: () => candidate } : null });
  }

  setConnectionState(state: RTCPeerConnectionState): void {
    this.connectionState = state;
    this.onconnectionstatechange?.();
  }

  setIceConnectionState(state: RTCIceConnectionState): void {
    this.iceConnectionState = state;
    this.oniceconnectionstatechange?.();
  }

  get sendsVideo(): boolean {
    return this.transceivers.some(
      (t) => t.sender.track !== null && (t.direction === "sendrecv" || t.direction === "sendonly"),
    );
  }

  /** Called by transceivers and addTrack: the browser fires negotiationneeded once stable. */
  needNegotiation(): void {
    if (this.closed) return;
    this.negotiationPending = true;
    queueMicrotask(() => this.maybeFireNegotiation());
  }

  // --- internals ---

  private maybeFireNegotiation(): void {
    if (this.closed || !this.negotiationPending || this.signalingState !== "stable") return;
    this.negotiationPending = false;
    this.onnegotiationneeded?.();
  }

  private sdp(): string {
    const body: SdpBody = {
      by: this.id,
      sends: this.sendsVideo,
      recv: this.transceivers.some((t) => t.direction === "sendrecv" || t.direction === "recvonly"),
      gen: this.iceGeneration,
      n: this.offersMade + this.answersMade,
    };
    return JSON.stringify(body);
  }

  private rollback(): void {
    this.rollbacks += 1;
    this.localDescription = null;
    this.setSignaling("stable");
  }

  private setSignaling(state: "stable" | "have-local-offer" | "have-remote-offer"): void {
    this.signalingState = state;
    this.onsignalingstatechange?.();
    if (state === "stable") queueMicrotask(() => this.maybeFireNegotiation());
  }

  private applyDirections(): void {
    for (const t of this.transceivers) t.currentDirection = t.direction;
  }

  private applyRemoteSending(sends: boolean): void {
    const transceiver = this.transceivers[0];
    const track = transceiver.receiver.track;
    if (sends && !this.remoteSending) {
      this.remoteSending = true;
      this.remoteStream.addTrack(track);
      this.ontrack?.({ track, streams: this.noStreamsInTrackEvent ? [] : [this.remoteStream], transceiver });
    } else if (!sends && this.remoteSending) {
      this.remoteSending = false;
      this.remoteStream.remoteRemove(track);
    }
  }

  private assertOpen(): void {
    if (this.closed) throw new DOMException("closed", "InvalidStateError");
  }
}

export const createFakePeerConnection = (config: RTCConfiguration) =>
  new FakePeerConnection(config) as unknown as RTCPeerConnection;

export const asFake = (pc: RTCPeerConnection) => pc as unknown as FakePeerConnection;

/** Let queued promise callbacks and microtasks run (works with fake timers too). */
export async function flush(rounds = 30): Promise<void> {
  for (let i = 0; i < rounds; i += 1) await Promise.resolve();
}
