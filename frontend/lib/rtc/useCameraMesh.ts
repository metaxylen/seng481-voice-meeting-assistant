"use client";
// The room's camera hook (T-49): your own camera plus every connection to the other speakers.
// The logic lives in mesh.ts and peerLink.ts; this file only ties it to React and the socket.

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { TURN_CREDENTIAL, TURN_URL, TURN_USERNAME } from "@/lib/config";
import { visibleCameraStatus } from "@/lib/rtc/cameraLimit";
import { cameraError, cameraSupported, openCamera, statusForError, stopStream } from "@/lib/rtc/camera";
import type {
  CameraError,
  CameraMesh,
  CameraRoomInput,
  CameraStatus,
  PeerDebug,
  PeerState,
  UseCameraMesh,
} from "@/lib/rtc/contract";
import { isVoiceEvent } from "@/lib/rtc/voice";
import { buildIceServers } from "@/lib/rtc/iceServers";
import {
  createCameraMesh,
  EMPTY_SNAPSHOT,
  type CameraMeshCore,
  type CameraMeshCoreOptions,
  type MeshRoster,
  type MeshSnapshot,
} from "@/lib/rtc/mesh";

declare global {
  interface Window {
    /** Set only with `?camdebug=1` in the page URL: summarised getStats of every connection. */
    __cameraDebug?: () => Promise<PeerDebug[]>;
  }
}

const ICE_SERVERS = buildIceServers({
  turnUrl: TURN_URL,
  turnUsername: TURN_USERNAME,
  turnCredential: TURN_CREDENTIAL,
});

/** The browser parts of a mesh: real connections and real timers. */
export function browserMeshDeps(): Pick<
  CameraMeshCoreOptions,
  "iceServers" | "createPeerConnection" | "setTimer" | "clearTimer"
> {
  return {
    iceServers: ICE_SERVERS,
    createPeerConnection: (config) => new RTCPeerConnection(config),
    setTimer: (fn, ms) => window.setTimeout(fn, ms),
    clearTimer: (handle) => window.clearTimeout(handle as number),
  };
}

/** Holds the current mesh (one per participant id) and forwards its snapshot to React. */
export type MeshHolder = {
  mesh(): CameraMeshCore | null;
  set(mesh: CameraMeshCore | null): void;
  subscribe(listener: () => void): () => void;
  getSnapshot(): MeshSnapshot;
  debug(): Promise<PeerDebug[]>;
};

export function createMeshHolder(): MeshHolder {
  let mesh: CameraMeshCore | null = null;
  let unsubscribe = () => {};
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const listener of [...listeners]) listener();
  };
  return {
    mesh() {
      return mesh;
    },
    set(next) {
      unsubscribe();
      mesh = next;
      unsubscribe = next ? next.subscribe(notify) : () => {};
      notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot() {
      return mesh ? mesh.getSnapshot() : EMPTY_SNAPSHOT;
    },
    debug() {
      return mesh ? mesh.debug() : Promise.resolve([]);
    },
  };
}

const noSubscribe = () => () => {};
const serverFalse = () => false;

/** True in a browser that can open a camera on this page (false while rendering on the server). */
export function useCameraSupported(): boolean {
  return useSyncExternalStore(noSubscribe, cameraSupported, serverFalse);
}

/** Pushes `participants` and `cameras` into the current mesh; returns the latest roster. */
export function useMeshRoster(
  holder: MeshHolder,
  participants: readonly { participant_id: string }[],
  cameras: readonly string[],
) {
  const rosterRef = useRef<MeshRoster>({ participantIds: [], camerasOn: [] });
  // Keys of plain ids: a new array with the same people must not reconcile again.
  const participantKey = participants.map((p) => p.participant_id).join(" ");
  const camerasKey = cameras.join(" ");
  useEffect(() => {
    const split = (key: string) => (key ? key.split(" ") : []);
    rosterRef.current = { participantIds: split(participantKey), camerasOn: split(camerasKey) };
    holder.mesh()?.setRoster(rosterRef.current);
  }, [holder, participantKey, camerasKey]);
  return rosterRef;
}

/** `window.__cameraDebug()` while the page URL has `?camdebug=1`. */
export function useCameraDebugHandle(holder: MeshHolder, enabled: boolean): void {
  useEffect(() => {
    if (!enabled || new URLSearchParams(window.location.search).get("camdebug") !== "1") return;
    const handle = () => holder.debug();
    window.__cameraDebug = handle;
    return () => {
      if (window.__cameraDebug === handle) delete window.__cameraDebug;
    };
  }, [holder, enabled]);
}

/** While the socket is down, every connection shows "reconnecting" (the camera stays on). */
export function usePeerStatesForSocket(
  peerStates: ReadonlyMap<string, PeerState>,
  socketOpen: boolean,
): ReadonlyMap<string, PeerState> {
  return useMemo(() => {
    if (socketOpen) return peerStates;
    return new Map([...peerStates.keys()].map((id) => [id, "reconnecting" as const]));
  }, [peerStates, socketOpen]);
}

export const useCameraMesh: UseCameraMesh = (room: CameraRoomInput, options = {}) => {
  const enabled = options.enabled ?? true;
  const { selfId, participants, ended, camera } = room;
  const [holder] = useState(createMeshHolder);
  const [status, setStatusState] = useState<CameraStatus>("off");
  const [error, setError] = useState<CameraError | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [limitCount, setLimitCount] = useState<number | null>(null);
  const statusRef = useRef<CameraStatus>("off");
  const streamRef = useRef<MediaStream | null>(null);
  const startToken = useRef(0);
  const mountedRef = useRef(false);
  const endedRef = useRef(ended);
  const channelRef = useRef(camera);
  const selfIdRef = useRef(selfId);
  const supported = useCameraSupported();
  const snapshot = useSyncExternalStore(holder.subscribe, holder.getSnapshot, holder.getSnapshot);

  useEffect(() => {
    channelRef.current = camera;
    selfIdRef.current = selfId;
    endedRef.current = ended;
  });

  const setStatus = useCallback((next: CameraStatus) => {
    statusRef.current = next;
    setStatusState(next);
  }, []);

  const stop = useCallback(() => {
    startToken.current += 1; // a pending start() gives up
    const wasOn = streamRef.current !== null;
    stopStream(streamRef.current);
    streamRef.current = null;
    holder.mesh()?.setLocalStream(null);
    setLocalStream(null);
    setError(null);
    setStatus("off");
    if (wasOn) channelRef.current.send({ type: "camera", on: false });
  }, [holder, setStatus]);

  const start = useCallback(async () => {
    if (!enabled || endedRef.current) return;
    if (statusRef.current === "starting" || statusRef.current === "on") return;
    const token = ++startToken.current;
    setError(null);
    setStatus("starting");
    const result = await openCamera();
    if (token !== startToken.current || !mountedRef.current || endedRef.current) {
      if ("stream" in result) stopStream(result.stream);
      return;
    }
    if ("error" in result) {
      setError(result.error);
      setStatus(statusForError(result.error));
      return;
    }
    const { stream } = result;
    streamRef.current = stream;
    // Peers must hear "camera on" before our first offer reaches them: the server keeps the
    // order of one socket, so send it first, then hand the stream to the mesh in the same tick.
    channelRef.current.send({ type: "camera", on: true });
    holder.mesh()?.setLocalStream(stream);
    setLocalStream(stream);
    setLimitCount(null);
    setStatus("on");
    // The browser can end the camera on its own (unplugged, permission revoked): same as off.
    stream.getVideoTracks()[0]?.addEventListener(
      "ended",
      () => {
        if (streamRef.current === stream) stop();
      },
      { once: true },
    );
  }, [enabled, holder, setStatus, stop]);

  const onLimit = useCallback(() => {
    if (statusRef.current !== "on" && statusRef.current !== "starting") return;
    startToken.current += 1;
    stopStream(streamRef.current);
    streamRef.current = null;
    holder.mesh()?.setLocalStream(null);
    setLocalStream(null);
    setError(cameraError("limit"));
    setStatus("limit");
    const self = selfIdRef.current;
    setLimitCount(channelRef.current.cameras.filter((id) => id !== self).length);
  }, [holder, setStatus]);
  const onLimitRef = useRef(onLimit);
  useEffect(() => {
    onLimitRef.current = onLimit;
  }, [onLimit]);

  const rosterRef = useMeshRoster(holder, participants, camera.cameras);

  // One mesh per participant id: a reconnect (new id), an ended meeting or `enabled: false`
  // closes every connection first. React StrictMode's create, destroy, create leaves one open.
  const subscribe = camera.subscribe;
  useEffect(() => {
    if (!enabled || !selfId || ended) return;
    const mesh = createCameraMesh({
      role: "speaker",
      selfId,
      send: (message) => channelRef.current.send(message),
      ...browserMeshDeps(),
    });
    holder.set(mesh);
    mesh.setRoster(rosterRef.current);
    const unsubscribe = subscribe((event) => {
      if (event.type === "camera_limit") onLimitRef.current();
      else if (!isVoiceEvent(event)) mesh.handleEvent(event); // live voice has its own mesh
    });
    const stream = streamRef.current;
    if (stream) {
      // A new join after a reconnect: announce the camera again, then reattach the same stream.
      channelRef.current.send({ type: "camera", on: true });
      mesh.setLocalStream(stream);
    }
    return () => {
      unsubscribe();
      mesh.close();
      if (holder.mesh() === mesh) holder.set(null);
    };
  }, [enabled, selfId, ended, subscribe, holder, rosterRef]);

  // The meeting ended: like stop(), without telling a room that no longer exists.
  useEffect(() => {
    if (!ended) return;
    startToken.current += 1;
    stopStream(streamRef.current);
    streamRef.current = null;
  }, [ended]);

  // Leaving the page turns the camera light off.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      startToken.current += 1;
      stopStream(streamRef.current);
      streamRef.current = null;
    };
  }, []);

  useCameraDebugHandle(holder, enabled);

  const toggle = useCallback(async () => {
    if (statusRef.current === "starting") return;
    if (statusRef.current === "on") stop();
    else await start();
  }, [start, stop]);

  const reconnectPeer = useCallback((participantId: string) => holder.mesh()?.reconnectPeer(participantId), [holder]);
  const debug = useCallback(() => holder.debug(), [holder]);
  const peerStates = usePeerStatesForSocket(snapshot.peerStates, room.status === "open");

  const others = camera.cameras.filter((id) => id !== selfId).length;
  // "limit" ends by itself when another camera turns off (no press needed).
  const liveStatus = visibleCameraStatus(status, limitCount, others);
  const shownStatus: CameraStatus = ended && (liveStatus === "on" || liveStatus === "starting") ? "off" : liveStatus;
  const roomFull = shownStatus === "limit";
  const shownError = ended || (status === "limit" && !roomFull) ? null : error;

  return useMemo<CameraMesh>(
    () => ({
      status: shownStatus,
      error: shownError,
      localStream: shownStatus === "on" ? localStream : null,
      remoteStreams: snapshot.remoteStreams,
      peerStates,
      camerasOn: camera.cameras,
      supported,
      roomFull,
      start,
      stop,
      toggle,
      retry: start,
      reconnectPeer,
      debug,
    }),
    [
      shownStatus,
      shownError,
      localStream,
      snapshot.remoteStreams,
      peerStates,
      camera.cameras,
      supported,
      roomFull,
      start,
      stop,
      toggle,
      reconnectPeer,
      debug,
    ],
  );
};
