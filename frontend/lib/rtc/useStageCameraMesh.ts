"use client";
// The projector's camera hook (T-49): receive-only connections to every speaker whose camera is
// on. It never opens a camera and never sends video.

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { StageCameraInput, StageCameraMesh, UseStageCameraMesh } from "@/lib/rtc/contract";
import { createCameraMesh } from "@/lib/rtc/mesh";
import { isVoiceEvent } from "@/lib/rtc/voice";
import {
  browserMeshDeps,
  createMeshHolder,
  useCameraDebugHandle,
  useMeshRoster,
  usePeerStatesForSocket,
} from "@/lib/rtc/useCameraMesh";

export const useStageCameraMesh: UseStageCameraMesh = (viewer: StageCameraInput, options = {}) => {
  const enabled = options.enabled ?? true;
  const { selfId, participants, ended, camera } = viewer;
  const [holder] = useState(createMeshHolder);
  const snapshot = useSyncExternalStore(holder.subscribe, holder.getSnapshot, holder.getSnapshot);
  const rosterRef = useMeshRoster(holder, participants, camera.cameras);

  // The channel object changes with every `cameras` update: read its send() through a ref so a
  // camera going on or off never rebuilds the mesh.
  const channelRef = useRef(camera);
  useEffect(() => {
    channelRef.current = camera;
  });

  const subscribe = camera.subscribe;
  useEffect(() => {
    if (!enabled || !selfId || ended) return;
    const mesh = createCameraMesh({
      role: "stage",
      selfId,
      send: (message) => channelRef.current.send(message),
      ...browserMeshDeps(),
    });
    holder.set(mesh);
    mesh.setRoster(rosterRef.current);
    const unsubscribe = subscribe((event) => {
      if (!isVoiceEvent(event)) mesh.handleEvent(event);
    });
    return () => {
      unsubscribe();
      mesh.close();
      if (holder.mesh() === mesh) holder.set(null);
    };
  }, [enabled, selfId, ended, subscribe, holder, rosterRef]);

  useCameraDebugHandle(holder, enabled);
  const debug = useCallback(() => holder.debug(), [holder]);
  const peerStates = usePeerStatesForSocket(snapshot.peerStates, viewer.status === "open");

  return useMemo<StageCameraMesh>(
    () => ({ remoteStreams: snapshot.remoteStreams, peerStates, camerasOn: camera.cameras, debug }),
    [snapshot.remoteStreams, peerStates, camera.cameras, debug],
  );
};
