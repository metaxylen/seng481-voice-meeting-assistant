"use client";
// The room's live voice hook: connects to every other speaker and hands back their audio streams.
// The microphone stream comes from useHandsFreeMic (the browser asks for the mic only once).

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { CameraChannel, PeerState } from "@/lib/rtc/contract";
import { browserMeshDeps } from "@/lib/rtc/useCameraMesh";
import { isVoiceEvent } from "@/lib/rtc/voice";
import {
  createVoiceMesh,
  EMPTY_VOICE_SNAPSHOT,
  type VoiceDebug,
  type VoiceMeshCore,
  type VoiceSnapshot,
} from "@/lib/rtc/voiceMesh";

declare global {
  interface Window {
    /** Set only with `?camdebug=1` in the page URL: audio statistics of every voice connection. */
    __voiceDebug?: () => Promise<VoiceDebug[]>;
  }
}

export type VoiceMesh = {
  remoteStreams: ReadonlyMap<string, MediaStream>;
  peerStates: ReadonlyMap<string, PeerState>;
  debug(): Promise<VoiceDebug[]>;
};

type Input = {
  selfId: string | null;
  participants: readonly { participant_id: string }[];
  ended: boolean;
  camera: CameraChannel;
  /** The mic stream while the microphone is on, null while it is off. */
  micStream: MediaStream | null;
  enabled?: boolean;
};

export function useVoiceMesh({ selfId, participants, ended, camera, micStream, enabled = true }: Input): VoiceMesh {
  const [holder] = useState(() => {
    let mesh: VoiceMeshCore | null = null;
    let unsubscribe = () => {};
    const listeners = new Set<() => void>();
    const notify = () => listeners.forEach((l) => l());
    return {
      mesh: () => mesh,
      set(next: VoiceMeshCore | null) {
        unsubscribe();
        mesh = next;
        unsubscribe = next ? next.subscribe(notify) : () => {};
        notify();
      },
      subscribe(listener: () => void) {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      getSnapshot: (): VoiceSnapshot => (mesh ? mesh.getSnapshot() : EMPTY_VOICE_SNAPSHOT),
    };
  });
  const snapshot = useSyncExternalStore(holder.subscribe, holder.getSnapshot, holder.getSnapshot);

  const channelRef = useRef(camera);
  const micRef = useRef(micStream);
  const idsKey = participants.map((p) => p.participant_id).join(" ");
  const idsRef = useRef<string[]>([]);
  useEffect(() => {
    channelRef.current = camera;
    micRef.current = micStream;
  });

  const subscribe = camera.subscribe;
  useEffect(() => {
    if (!enabled || !selfId || ended) return;
    const mesh = createVoiceMesh({
      selfId,
      send: (message) => channelRef.current.send(message),
      ...browserMeshDeps(),
    });
    holder.set(mesh);
    mesh.setRoster(idsRef.current);
    mesh.setMicStream(micRef.current);
    const unsubscribe = subscribe((event) => {
      if (event.type === "rtc_close" || isVoiceEvent(event)) mesh.handleEvent(event);
    });
    return () => {
      unsubscribe();
      mesh.close();
      if (holder.mesh() === mesh) holder.set(null);
    };
  }, [enabled, selfId, ended, subscribe, holder]);

  useEffect(() => {
    idsRef.current = idsKey ? idsKey.split(" ") : [];
    holder.mesh()?.setRoster(idsRef.current);
  }, [holder, idsKey]);

  useEffect(() => {
    holder.mesh()?.setMicStream(micStream);
  }, [holder, micStream]);

  useEffect(() => {
    if (!enabled || new URLSearchParams(window.location.search).get("camdebug") !== "1") return;
    const handle = () => holder.mesh()?.debug() ?? Promise.resolve([]);
    window.__voiceDebug = handle;
    return () => {
      if (window.__voiceDebug === handle) delete window.__voiceDebug;
    };
  }, [holder, enabled]);

  const debug = useCallback(() => holder.mesh()?.debug() ?? Promise.resolve([]), [holder]);
  return useMemo(
    () => ({ remoteStreams: snapshot.remoteStreams, peerStates: snapshot.peerStates, debug }),
    [snapshot, debug],
  );
}
