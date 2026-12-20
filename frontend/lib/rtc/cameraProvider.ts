"use client";
// The one place that decides which camera the room uses (T-50): the real engine (T-49) or, in a
// dev build with `?fakecam=N` or the demo room, the canvas fake. Both hooks are always called in
// the same order (rules of hooks); the one that is not used gets `enabled: false` and does nothing.

import { useMemo } from "react";
import type { UseCameraMesh } from "@/lib/rtc/contract";
import { fakeRoster, useFakeCameraConfig, useFakeCameraMesh } from "@/lib/rtc/fakeCameraMesh";
import { useCameraMesh } from "@/lib/rtc/useCameraMesh";

export const useRoomCamera: UseCameraMesh = (room, options = {}) => {
  const enabled = options.enabled ?? true;
  const fakeActive = useFakeCameraConfig() !== null;
  const fake = useFakeCameraMesh(room, { enabled: enabled && fakeActive });
  const real = useCameraMesh(room, { enabled: enabled && !fakeActive });
  return fakeActive ? fake : real;
};

type Person = { participant_id: string; name: string; language: string };

/** The room's people for the tiles: the real ones, plus the fake's extra people when it is on. */
export function useRoomCameraPeople<P extends Person>(participants: readonly P[], selfId: string | null): readonly Person[] {
  const config = useFakeCameraConfig();
  return useMemo(() => {
    if (!config) return participants;
    const { people } = fakeRoster(config, participants, selfId);
    return people.length > 0 ? [...participants, ...people] : participants;
  }, [config, participants, selfId]);
}
