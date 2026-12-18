// All camera connections of one person (T-49): which links exist, what they receive, and a
// snapshot for React. No React here; useCameraMesh and useStageCameraMesh wrap it.
import type { CameraClientMessage, PeerDebug, PeerState, RtcServerEvent } from "@/lib/rtc/contract";
import { isPolite } from "@/lib/rtc/participantOrder";
import { PeerLink, type SignalEvent } from "@/lib/rtc/peerLink";

/** An offer from someone not (yet) in the roster waits this long for the roster to catch up. */
export const PENDING_OFFER_MS = 5_000;
/** Stalled connections (PeerLink `onStalled`) replaced automatically per person until one connects. */
export const MAX_AUTO_REBUILDS = 3;
const MAX_PENDING_EVENTS = 50;

export type CameraMeshCoreOptions = {
  role: "speaker" | "stage";
  selfId: string;
  send: (message: CameraClientMessage) => boolean;
  iceServers: RTCIceServer[];
  createPeerConnection: (config: RTCConfiguration) => RTCPeerConnection;
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (handle: unknown) => void;
  /** Milliseconds now. Defaults to Date.now. */
  now?: () => number;
  createStream?: () => MediaStream;
  log?: (message: string) => void;
};

export type MeshRoster = {
  /** Speakers in the room (`participants`), yourself included. */
  participantIds: readonly string[];
  /** Ids whose camera is on, oldest first. */
  camerasOn: readonly string[];
};

export type MeshSnapshot = {
  remoteStreams: ReadonlyMap<string, MediaStream>;
  peerStates: ReadonlyMap<string, PeerState>;
};

export type CameraMeshCore = {
  setLocalStream(stream: MediaStream | null): void;
  setRoster(roster: MeshRoster): void;
  handleEvent(event: RtcServerEvent): void;
  reconnectPeer(participantId: string): void;
  debug(): Promise<PeerDebug[]>;
  close(): void;
  getSnapshot(): MeshSnapshot;
  subscribe(listener: () => void): () => void;
};

/** "speaker": a link to someone in `participants`; "stage": a link the projector started. */
type LinkKind = "speaker" | "stage";
type Entry = { link: PeerLink; kind: LinkKind };
type Stat = Record<string, unknown>;

export const EMPTY_SNAPSHOT: MeshSnapshot = { remoteStreams: new Map(), peerStates: new Map() };

export function createCameraMesh(options: CameraMeshCoreOptions): CameraMeshCore {
  const { role, selfId } = options;
  const now = options.now ?? Date.now;
  const links = new Map<string, Entry>();
  const pending = new Map<string, { at: number; events: SignalEvent[] }>();
  const lastBytes = new Map<string, { bytes: number; at: number }>();
  const autoRebuilds = new Map<string, number>();
  const listeners = new Set<() => void>();
  let local: MediaStream | null = null;
  let roster: MeshRoster = { participantIds: [], camerasOn: [] };
  let snapshot: MeshSnapshot = EMPTY_SNAPSHOT;
  let closed = false;

  function publish(next: MeshSnapshot): void {
    snapshot = next;
    for (const listener of [...listeners]) listener();
  }

  function setStream(id: string, stream: MediaStream | null): void {
    const current = snapshot.remoteStreams.get(id) ?? null;
    if (current === stream) return;
    const next = new Map(snapshot.remoteStreams);
    if (stream) next.set(id, stream);
    else next.delete(id);
    publish({ ...snapshot, remoteStreams: next });
  }

  function setState(id: string, state: PeerState): void {
    if (snapshot.peerStates.get(id) === state) return;
    const next = new Map(snapshot.peerStates);
    next.set(id, state);
    publish({ ...snapshot, peerStates: next });
  }

  function forget(id: string): void {
    const hasStream = snapshot.remoteStreams.has(id);
    const hasState = snapshot.peerStates.has(id);
    if (!hasStream && !hasState) return;
    const remoteStreams = new Map(snapshot.remoteStreams);
    const peerStates = new Map(snapshot.peerStates);
    remoteStreams.delete(id);
    peerStates.delete(id);
    publish({
      remoteStreams: hasStream ? remoteStreams : snapshot.remoteStreams,
      peerStates: hasState ? peerStates : snapshot.peerStates,
    });
  }

  /** Every sending link gets the bitrate for the new number of links (except `skip`, just made). */
  function refreshBitrates(skip?: string): void {
    if (closed || role === "stage" || !local) return;
    for (const [id, entry] of links) if (id !== skip) void entry.link.refreshBitrate();
  }

  function createLink(id: string, kind: LinkKind): PeerLink {
    // The stage is always polite; a speaker is never polite towards the stage.
    const polite = role === "stage" ? true : kind === "stage" ? false : isPolite(selfId, id);
    let self: PeerLink | null = null;
    const isCurrent = () => self === null || links.get(id)?.link === self;
    const link = new PeerLink({
      selfId,
      remoteId: id,
      polite,
      iceServers: options.iceServers,
      createPeerConnection: options.createPeerConnection,
      send: options.send,
      onRemoteStream: (stream) => {
        if (!closed && isCurrent()) setStream(id, stream);
      },
      onState: (state) => {
        if (closed || !isCurrent()) return;
        if (state === "connected") autoRebuilds.delete(id);
        setState(id, state);
      },
      onStalled: () => {
        if (closed || !isCurrent()) return;
        const used = autoRebuilds.get(id) ?? 0;
        if (used >= MAX_AUTO_REBUILDS) return; // the watchdog ends in "failed": "Reconnect" stays
        autoRebuilds.set(id, used + 1);
        rebuild(id);
      },
      setTimer: options.setTimer,
      clearTimer: options.clearTimer,
      now,
      receiveOnly: role === "stage",
      peerCount: () => links.size,
      createStream: options.createStream,
      log: options.log,
    });
    self = link;
    links.set(id, { link, kind });
    if (local && role === "speaker") void link.setLocalStream(local);
    refreshBitrates(id);
    return link;
  }

  function closeLink(id: string): void {
    const entry = links.get(id);
    if (!entry) return;
    links.delete(id);
    lastBytes.delete(id);
    entry.link.close();
    forget(id);
    refreshBitrates();
  }

  /** A fresh RTCPeerConnection to one person (a tile's "Reconnect", or a stalled connection). */
  function rebuild(id: string): void {
    const entry = links.get(id);
    if (closed || !entry) return;
    closeLink(id);
    if (!useful(id, entry)) return;
    const link = createLink(id, entry.kind);
    // Without a camera of ours nothing would start a negotiation: ask for their video.
    if (role === "speaker" && !local && entry.kind === "speaker") link.requestVideo();
  }

  function useful(id: string, entry: Entry): boolean {
    if (role === "stage") return id !== selfId && roster.camerasOn.includes(id);
    if (entry.kind === "stage") return local !== null; // the projector only receives
    if (!roster.participantIds.includes(id)) return false;
    return local !== null || roster.camerasOn.includes(id);
  }

  function deliver(id: string, entry: Entry, event: SignalEvent): void {
    void entry.link.receive(event).then((applied) => {
      // An offer the old connection cannot take (for example after the other side rebuilt its
      // connection): start a fresh one and apply the offer there, once.
      if (applied || event.type !== "rtc_offer" || closed || links.get(id) !== entry) return;
      closeLink(id);
      const fresh = createLink(id, entry.kind);
      void fresh.receive(event);
    });
  }

  function acceptPending(): void {
    for (const [id, waiting] of [...pending]) {
      if (now() - waiting.at > PENDING_OFFER_MS) {
        pending.delete(id);
        continue;
      }
      if (links.has(id) || !roster.participantIds.includes(id)) continue;
      pending.delete(id);
      const link = createLink(id, "speaker");
      const entry = links.get(id);
      if (!entry || entry.link !== link) continue;
      for (const event of waiting.events) deliver(id, entry, event);
    }
  }

  function reconcile(): void {
    if (closed) return;
    for (const [id, entry] of [...links]) {
      if (entry.kind === "stage" && roster.participantIds.includes(id)) entry.kind = "speaker";
      if (!useful(id, entry)) closeLink(id);
    }
    if (role === "stage") {
      for (const id of roster.camerasOn) if (id !== selfId && !links.has(id)) createLink(id, "speaker");
      return;
    }
    if (local) {
      for (const id of roster.participantIds) if (id !== selfId && !links.has(id)) createLink(id, "speaker");
    }
    acceptPending();
  }

  return {
    setLocalStream(stream) {
      if (closed || role === "stage") return;
      if (stream) {
        // Video only: an audio track never leaves this browser.
        for (const track of stream.getAudioTracks()) {
          track.stop();
          stream.removeTrack(track);
        }
      }
      if (stream === local) return;
      local = stream;
      for (const entry of links.values()) void entry.link.setLocalStream(stream);
      reconcile();
    },

    setRoster(next) {
      if (closed) return;
      roster = { participantIds: [...next.participantIds], camerasOn: [...next.camerasOn] };
      reconcile();
    },

    handleEvent(event) {
      if (closed) return;
      if (event.type === "camera_limit") return; // the hook turns the camera off
      if (event.type === "rtc_close") {
        pending.delete(event.participant_id);
        closeLink(event.participant_id);
        return;
      }
      const id = event.from;
      if (id === selfId) return;
      const entry = links.get(id);
      if (entry) {
        deliver(id, entry, event);
        return;
      }
      const waiting = pending.get(id);
      if (event.type !== "rtc_offer") {
        // An answer or candidate for nobody is dropped, unless its offer is waiting.
        if (waiting && waiting.events.length < MAX_PENDING_EVENTS) waiting.events.push(event);
        return;
      }
      if (role === "stage") return; // the projector only receives and makes its own offers
      const inRoster = roster.participantIds.includes(id);
      if (local || inRoster) {
        createLink(id, inRoster ? "speaker" : "stage");
        const created = links.get(id);
        if (created) deliver(id, created, event);
        return;
      }
      // Camera off and an id we have not heard of: the `participants` update may still be on its
      // way through React. Keep the offer briefly; reconcile() takes it once the roster has the id.
      pending.set(id, { at: now(), events: [event] });
    },

    reconnectPeer(participantId) {
      rebuild(participantId);
    },

    async debug() {
      const result: PeerDebug[] = [];
      for (const [id, entry] of [...links]) {
        const pendingStats = entry.link.getStats();
        let report: RTCStatsReport | null = null;
        try {
          report = pendingStats ? await pendingStats : null;
        } catch {
          report = null; // a closing connection: the entry shows its state without numbers
        }
        result.push(summarise(id, entry.link, report));
      }
      return result;
    },

    close() {
      if (closed) return;
      for (const id of [...links.keys()]) closeLink(id);
      closed = true;
      pending.clear();
      listeners.clear();
      local = null;
    },

    getSnapshot() {
      return snapshot;
    },

    subscribe(listener) {
      if (closed) return () => {};
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };

  function summarise(id: string, link: PeerLink, report: RTCStatsReport | null): PeerDebug {
    const entries: Stat[] = [];
    report?.forEach((value: Stat) => entries.push(value));
    const byId = new Map(entries.map((s) => [s.id as string, s]));
    const pair = entries.find((s) => s.type === "candidate-pair" && s.nominated === true && s.state === "succeeded");
    const localType = pair ? byId.get(pair.localCandidateId as string)?.candidateType : undefined;
    const remoteType = pair ? byId.get(pair.remoteCandidateId as string)?.candidateType : undefined;
    const candidateType = remoteType === "relay" ? "relay" : asCandidateType(localType);
    const inbound = entries.find((s) => s.type === "inbound-rtp" && (s.kind === "video" || s.mediaType === "video"));
    const bytes = num(inbound?.bytesReceived);
    let bitrateKbps: number | null = null;
    if (bytes !== null) {
      const at = now();
      const previous = lastBytes.get(id);
      if (previous && at > previous.at) {
        bitrateKbps = Math.round(((bytes - previous.bytes) * 8) / (at - previous.at));
      }
      lastBytes.set(id, { bytes, at });
    }
    const rtt = num(pair?.currentRoundTripTime);
    return {
      peerId: id,
      state: link.state,
      iceConnectionState: link.connection.iceConnectionState,
      candidateType,
      rttMs: rtt === null ? null : Math.round(rtt * 1000),
      frameWidth: num(inbound?.frameWidth),
      frameHeight: num(inbound?.frameHeight),
      framesPerSecond: num(inbound?.framesPerSecond),
      packetsLost: num(inbound?.packetsLost),
      bitrateKbps,
    };
  }
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asCandidateType(value: unknown): PeerDebug["candidateType"] {
  return value === "host" || value === "srflx" || value === "prflx" || value === "relay" ? value : null;
}
