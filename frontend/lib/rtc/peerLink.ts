// One camera connection to one remote person (T-49): exactly one RTCPeerConnection, video only.
// Perfect negotiation (https://www.w3.org/TR/webrtc/#perfect-negotiation-example): both sides may
// offer at any time; when two offers collide the polite side gives way and the impolite side
// ignores the other offer. No React here: the mesh owns the links, the hooks own the mesh.
import { videoBitrateForPeers } from "@/lib/rtc/cameraQuality";
import type { CameraClientMessage, PeerState, RtcServerEvent } from "@/lib/rtc/contract";

export const DISCONNECT_GRACE_MS = 4_000;
/**
 * A connection still not up this long after a finished negotiation is treated as failed (ICE
 * restart, then "failed"). Chrome can leave a connection at "new" for ever without firing
 * "failed", for example when its candidate gathering stalls; on a LAN video starts in under 1 s.
 */
export const NEGOTIATION_TIMEOUT_MS = 6_000;
/**
 * A local description with not one ICE candidate after this long means this connection's
 * gathering is dead: Chrome sometimes never gathers again after the polite side rolled its offer
 * back (PR #60 review; 2 of 60 same-moment starts), and restartIce() does not revive it. The link
 * reports `onStalled` and the mesh replaces the whole RTCPeerConnection.
 */
export const GATHER_TIMEOUT_MS = 2_000;
export const RESTART_DELAYS_MS = [1_000, 2_000, 4_000] as const;

export type SignalEvent = Extract<RtcServerEvent, { type: "rtc_offer" | "rtc_answer" | "rtc_ice" }>;

export type PeerLinkOptions = {
  selfId: string;
  remoteId: string;
  polite: boolean;
  iceServers: RTCIceServer[];
  createPeerConnection: (config: RTCConfiguration) => RTCPeerConnection;
  send: (message: CameraClientMessage) => boolean;
  onRemoteStream: (stream: MediaStream | null) => void;
  onState: (state: PeerState) => void;
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (handle: unknown) => void;
  /** Milliseconds now; for statistics only. Defaults to Date.now. */
  now?: () => number;
  /** How many connections send this camera now (sets the bitrate). Defaults to 1. */
  peerCount?: () => number;
  /** The stage's link: offers a receive-only video line and never sends. */
  receiveOnly?: boolean;
  /** Builds a stream when a track event comes without one. Defaults to `new MediaStream()`. */
  createStream?: () => MediaStream;
  /** Where non-fatal problems go (never a credential). Defaults to console.warn. */
  log?: (message: string) => void;
  /** This connection gathers no ICE candidates: replace it (called at most once per link). */
  onStalled?: () => void;
};

type SendParameters = RTCRtpSendParameters & { degradationPreference?: string };

export class PeerLink {
  readonly remoteId: string;
  readonly polite: boolean;
  private readonly pc: RTCPeerConnection;
  private readonly options: PeerLinkOptions;
  private closed = false;
  private makingOffer = false;
  private ignoreOffer = false;
  private pendingIce: RTCIceCandidateInit[] = [];
  private iceErrorLogged = false;
  private sender: RTCRtpSender | null = null;
  private transceiver: RTCRtpTransceiver | null = null;
  private ownStream: MediaStream | null = null;
  private reported: MediaStream | null = null;
  private currentState: PeerState = "connecting";
  private restarts = 0;
  private disconnectTimer: unknown = null;
  private restartTimer: unknown = null;
  private watchdogTimer: unknown = null;
  private gatherTimer: unknown = null;
  private localCandidates = 0;
  private stalled = false;
  /** Incoming signals and local stream changes run one after another, in arrival order. */
  private chain: Promise<unknown> = Promise.resolve();

  constructor(options: PeerLinkOptions) {
    this.options = options;
    this.remoteId = options.remoteId;
    this.polite = options.polite;
    this.pc = options.createPeerConnection({ iceServers: options.iceServers });
    const pc = this.pc;

    // Offers run in the same queue as incoming signals: a remote offer is never applied while our
    // own setLocalDescription() is still running (that collision left Chrome gathering no
    // candidates at all in about 4 of 10 same-moment starts, PR #60 review).
    pc.onnegotiationneeded = () => void this.enqueue(() => this.makeOffer());
    pc.onicecandidate = (event) => {
      if (!event.candidate) return; // end of candidates is not sent
      this.localCandidates += 1;
      this.send({ type: "rtc_ice", to: this.remoteId, candidate: event.candidate.toJSON() });
    };
    pc.ontrack = (event) => this.onTrack(event);
    pc.onconnectionstatechange = () => this.onConnectionState();
    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === "failed" && pc.connectionState !== "failed") this.recover();
    };

    options.onState("connecting");
    if (options.receiveOnly) {
      this.transceiver = pc.addTransceiver("video", { direction: "recvonly" });
    }
  }

  /** For statistics and tests: the connection this link owns. */
  get connection(): RTCPeerConnection {
    return this.pc;
  }

  get state(): PeerState {
    return this.currentState;
  }

  get isClosed(): boolean {
    return this.closed;
  }

  /**
   * Apply one signaling message. Resolves false only when an offer could not be applied (the
   * mesh then rebuilds the connection); never rejects.
   */
  receive(event: SignalEvent): Promise<boolean> {
    if (this.closed) return Promise.resolve(true);
    return this.enqueue(() => this.handle(event));
  }

  /** Send this camera (or stop sending with null). Never stops a track: the mesh owns them. */
  setLocalStream(stream: MediaStream | null): Promise<void> {
    if (this.closed) return Promise.resolve();
    return this.enqueue(() => this.applyLocalStream(stream));
  }

  /**
   * Ask for their video without sending ours: adds a receive-only line, which starts a
   * negotiation. Used when a connection is rebuilt while this camera is off.
   */
  requestVideo(): void {
    if (this.closed || this.transceiver) return;
    this.transceiver = this.pc.addTransceiver("video", { direction: "recvonly" });
  }

  /** Start recovery again after `failed` (a tile's "Try again"). */
  retry(): void {
    if (this.closed) return;
    this.clearTimers();
    this.restarts = 0;
    this.setState("reconnecting");
    this.pc.restartIce();
  }

  getStats(): Promise<RTCStatsReport> | null {
    return this.closed ? null : this.pc.getStats();
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.clearTimers();
    const pc = this.pc;
    pc.onnegotiationneeded = null;
    pc.onicecandidate = null;
    pc.ontrack = null;
    pc.onconnectionstatechange = null;
    pc.oniceconnectionstatechange = null;
    if (this.reported) this.reported.onremovetrack = null;
    this.pendingIce = [];
    try {
      pc.close();
    } catch (err) {
      this.log(`closing the connection to ${this.remoteId} failed: ${describe(err)}`);
    }
  }

  // --- negotiation ---

  private async makeOffer(): Promise<void> {
    // Not stable: an offer is being answered; the browser asks again once it is stable.
    if (this.closed || this.pc.signalingState !== "stable") return;
    try {
      this.makingOffer = true;
      this.localCandidates = 0;
      await this.pc.setLocalDescription();
      const local = this.pc.localDescription;
      if (!this.closed && local?.type === "offer") {
        this.send({ type: "rtc_offer", to: this.remoteId, sdp: local.sdp });
        this.armGatherCheck();
      }
    } catch (err) {
      if (!this.closed) this.log(`offer to ${this.remoteId} failed: ${describe(err)}`);
    } finally {
      this.makingOffer = false;
    }
  }

  private async handle(event: SignalEvent): Promise<boolean> {
    if (this.closed) return true;
    const pc = this.pc;
    if (event.type === "rtc_ice") {
      await this.addIce(event.candidate);
      return true;
    }
    if (event.type === "rtc_answer") {
      if (pc.signalingState !== "have-local-offer") return true; // late or duplicate answer
      try {
        await pc.setRemoteDescription({ type: "answer", sdp: event.sdp });
      } catch (err) {
        if (!this.closed) this.log(`answer from ${this.remoteId} failed: ${describe(err)}`);
        return true;
      }
      await this.flushIce();
      this.armWatchdog();
      return true;
    }
    const collision = this.makingOffer || pc.signalingState !== "stable";
    this.ignoreOffer = !this.polite && collision;
    if (this.ignoreOffer) return true;
    try {
      // Polite side with its own offer out: take it back explicitly before applying theirs.
      if (collision) await pc.setLocalDescription({ type: "rollback" });
      if (this.closed) return true;
      await pc.setRemoteDescription({ type: "offer", sdp: event.sdp });
      if (this.closed) return true;
      await this.flushIce();
      this.localCandidates = 0;
      await pc.setLocalDescription();
      const local = pc.localDescription;
      if (!this.closed && local?.type === "answer") {
        this.send({ type: "rtc_answer", to: this.remoteId, sdp: local.sdp });
        this.armWatchdog();
        this.armGatherCheck();
      }
      return true;
    } catch (err) {
      if (this.closed) return true;
      this.log(`offer from ${this.remoteId} failed: ${describe(err)}`);
      return false;
    }
  }

  private async addIce(candidate: RTCIceCandidateInit): Promise<void> {
    if (!this.pc.remoteDescription) {
      // Candidates of an offer we ignored belong to nothing: drop them quietly.
      if (!this.ignoreOffer) this.pendingIce.push(candidate);
      return;
    }
    await this.tryAddIce(candidate);
  }

  private async flushIce(): Promise<void> {
    const queued = this.pendingIce;
    this.pendingIce = [];
    for (const candidate of queued) await this.tryAddIce(candidate);
  }

  private async tryAddIce(candidate: RTCIceCandidateInit): Promise<void> {
    try {
      await this.pc.addIceCandidate(candidate);
    } catch (err) {
      if (this.closed || this.ignoreOffer || this.iceErrorLogged) return;
      this.iceErrorLogged = true;
      this.log(`ICE candidate from ${this.remoteId} was refused: ${describe(err)}`);
    }
  }

  // --- media ---

  private async applyLocalStream(stream: MediaStream | null): Promise<void> {
    if (this.closed || this.options.receiveOnly) return;
    const track = stream?.getVideoTracks()[0] ?? null;
    if (stream && track) {
      if (!this.sender) {
        this.sender = this.pc.addTrack(track, stream);
        this.transceiver = this.pc.getTransceivers().find((t) => t.sender === this.sender) ?? null;
        await this.limitBitrate(this.sender);
        return;
      }
      if (this.sender.track === track && this.transceiver?.direction === "sendrecv") return;
      if (this.sender.track !== track) await this.sender.replaceTrack(track);
      if (this.closed) return;
      if (this.transceiver && this.transceiver.direction !== "sendrecv") this.transceiver.direction = "sendrecv";
      await this.limitBitrate(this.sender);
      return;
    }
    if (!this.sender) return;
    await this.sender.replaceTrack(null);
    if (this.closed) return;
    // Keep the line so their video can still arrive, and renegotiate it to receive only.
    if (this.transceiver && this.transceiver.direction !== "recvonly") this.transceiver.direction = "recvonly";
  }

  /** The room got more or fewer connections: give each one a fitting share of the upload. */
  refreshBitrate(): Promise<void> {
    if (this.closed) return Promise.resolve();
    return this.enqueue(async () => {
      if (this.sender?.track) await this.limitBitrate(this.sender);
    });
  }

  private async limitBitrate(sender: RTCRtpSender): Promise<void> {
    try {
      const parameters = sender.getParameters() as SendParameters;
      if (!parameters.encodings || parameters.encodings.length === 0) parameters.encodings = [{}];
      parameters.encodings[0].maxBitrate = videoBitrateForPeers(this.options.peerCount?.() ?? 1);
      parameters.degradationPreference = "maintain-framerate";
      await sender.setParameters(parameters);
    } catch (err) {
      // A browser that refuses still sends video, only without the cap.
      if (!this.closed) this.log(`video bitrate limit not applied: ${describe(err)}`);
    }
  }

  private onTrack(event: RTCTrackEvent): void {
    if (this.closed) return;
    const { track } = event;
    if (track.kind !== "video") {
      track.stop(); // video only: an audio track would echo in the hall
      return;
    }
    let stream = event.streams[0];
    if (!stream) {
      this.ownStream ??= (this.options.createStream ?? (() => new MediaStream()))();
      stream = this.ownStream;
      if (!stream.getTracks().includes(track)) stream.addTrack(track);
    }
    const shown = stream;
    shown.onremovetrack = () => {
      if (this.reported === shown && shown.getVideoTracks().length === 0) this.report(null);
    };
    track.onended = () => {
      if (this.reported === shown) this.report(null);
    };
    this.report(shown);
  }

  private report(stream: MediaStream | null): void {
    if (this.closed || this.reported === stream) return;
    this.reported = stream;
    this.options.onRemoteStream(stream);
  }

  // --- connection state and recovery ---

  /** After our own description: at least one local candidate must appear in GATHER_TIMEOUT_MS. */
  private armGatherCheck(): void {
    if (this.closed || this.stalled || !this.options.onStalled) return;
    if (this.gatherTimer !== null) this.options.clearTimer(this.gatherTimer);
    this.gatherTimer = this.options.setTimer(() => {
      this.gatherTimer = null;
      const pc = this.pc;
      if (this.closed || this.stalled || this.localCandidates > 0) return;
      if (pc.iceGatheringState === "complete" || pc.connectionState === "connected") return;
      this.stalled = true;
      this.log(`no ICE candidates for ${this.remoteId} in ${GATHER_TIMEOUT_MS} ms; replacing the connection`);
      this.options.onStalled?.();
    }, GATHER_TIMEOUT_MS);
  }

  /** Both descriptions are set: the connection must come up within NEGOTIATION_TIMEOUT_MS. */
  private armWatchdog(): void {
    if (this.closed || this.pc.connectionState === "connected") return;
    if (this.watchdogTimer !== null) this.options.clearTimer(this.watchdogTimer);
    this.watchdogTimer = this.options.setTimer(() => {
      this.watchdogTimer = null;
      if (this.closed || this.pc.connectionState === "connected") return;
      this.log(`connection to ${this.remoteId} did not start in ${NEGOTIATION_TIMEOUT_MS} ms; restarting ICE`);
      this.recover();
    }, NEGOTIATION_TIMEOUT_MS);
  }

  private onConnectionState(): void {
    if (this.closed) return;
    switch (this.pc.connectionState) {
      case "connected":
        this.clearTimers();
        this.restarts = 0;
        this.setState("connected");
        break;
      case "disconnected":
        this.setState("reconnecting");
        if (this.disconnectTimer === null && this.restartTimer === null) {
          this.disconnectTimer = this.options.setTimer(() => {
            this.disconnectTimer = null;
            if (!this.closed && this.pc.connectionState !== "connected") this.recover();
          }, DISCONNECT_GRACE_MS);
        }
        break;
      case "failed":
        this.recover();
        break;
      default:
        break;
    }
  }

  private recover(): void {
    if (this.closed) return;
    if (this.disconnectTimer !== null) {
      this.options.clearTimer(this.disconnectTimer);
      this.disconnectTimer = null;
    }
    if (this.restartTimer !== null) return;
    if (this.restarts >= RESTART_DELAYS_MS.length) {
      this.setState("failed");
      return;
    }
    this.setState("reconnecting");
    this.restartTimer = this.options.setTimer(() => {
      this.restartTimer = null;
      if (this.closed) return;
      this.restarts += 1;
      this.pc.restartIce();
    }, RESTART_DELAYS_MS[this.restarts]);
  }

  private clearTimers(): void {
    if (this.disconnectTimer !== null) this.options.clearTimer(this.disconnectTimer);
    if (this.restartTimer !== null) this.options.clearTimer(this.restartTimer);
    if (this.watchdogTimer !== null) this.options.clearTimer(this.watchdogTimer);
    this.disconnectTimer = null;
    this.restartTimer = null;
    this.watchdogTimer = null;
    this.clearGatherCheck();
  }

  private clearGatherCheck(): void {
    if (this.gatherTimer !== null) this.options.clearTimer(this.gatherTimer);
    this.gatherTimer = null;
  }

  private setState(state: PeerState): void {
    if (this.closed || state === this.currentState) return;
    this.currentState = state;
    this.options.onState(state);
  }

  // --- helpers ---

  private send(message: CameraClientMessage): void {
    if (!this.closed) this.options.send(message);
  }

  private log(message: string): void {
    (this.options.log ?? ((m: string) => console.warn(`[camera] ${m}`)))(message);
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.chain.then(fn, fn);
    this.chain = run.catch(() => undefined);
    return run;
  }
}

function describe(err: unknown): string {
  if (err instanceof Error || err instanceof DOMException) return `${err.name}: ${err.message}`;
  return String(err);
}
