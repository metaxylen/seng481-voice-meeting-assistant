// Who the projector shows above the giant captions (T-51). Pure: the stage screen calls
// `pickFeatured` on a clock and keeps the three numbers it returns (`id`, when it started and
// `pending`) between calls. Everything works on participant ids, never on names, so two people
// called "Guest" or a renamed person cannot be mixed up.
import type { SpeakerActivity } from "@/lib/roomState";
import type { StageCaption } from "@/lib/stage";

/** The person on screen stays at least this long before someone else may replace them. */
export const FEATURE_MIN_DWELL_MS = 1500;
/** A new speaker must have been speaking this long before they replace the person on screen. */
export const FEATURE_SPEAK_DEBOUNCE_MS = 350;
/** After a caption arrives, its author stays the featured person for this long. */
export const FEATURE_AFTERGLOW_MS = 6000;

export type FeatureReason = "speaking" | "last_caption" | "kept" | "first_camera" | "none";
export type FeaturePending = { id: string; since: number };

export type FeatureInput = {
  /** Who is talking (T-42). Only entries in phase `speaking` count. */
  speakers: readonly SpeakerActivity[];
  /** Captions oldest first; only the newest one can feature its author. */
  captions: readonly StageCaption[];
  /** Participant ids whose camera is on, oldest first. */
  camerasOn: readonly string[];
  /** True when a video from this participant has really arrived. */
  hasStream: (id: string) => boolean;
  /** The person on screen now, and since when (the same clock as `now`). */
  current: string | null;
  currentSince: number;
  /** The person waiting to replace `current`, as returned by the last call. */
  pending: FeaturePending | null;
  now: number;
};

export type FeatureResult = { id: string | null; reason: FeatureReason; pending: FeaturePending | null };

type Wanted = { id: string; reason: "speaking" | "last_caption" | "kept" | "first_camera"; since: number };

/**
 * Rule, in this order: (1) someone speaking now (the one who started last); (2) the author of the
 * newest caption for 6 s after it arrived; (3) the person on screen, while their video exists;
 * (4) the first camera with a video. Only people in `camerasOn` with a video can be featured.
 * A new person replaces the current one only after `FEATURE_SPEAK_DEBOUNCE_MS` of speaking (a
 * caption author needs no such wait) and only once the current one had `FEATURE_MIN_DWELL_MS`.
 * When the current video is gone the switch is immediate.
 */
export function pickFeatured(input: FeatureInput): FeatureResult {
  const { speakers, captions, camerasOn, hasStream, current, currentSince, pending, now } = input;
  const eligible = (id: string) => camerasOn.includes(id) && hasStream(id);

  let wanted: Wanted | null = null;
  for (const s of speakers) {
    if (s.phase !== "speaking" || !eligible(s.participantId)) continue;
    if (!wanted || s.since >= wanted.since) {
      wanted = { id: s.participantId, reason: "speaking", since: s.since };
    }
  }
  const newest = captions[captions.length - 1];
  if (
    !wanted &&
    newest?.speakerId &&
    now - newest.receivedAt < FEATURE_AFTERGLOW_MS &&
    eligible(newest.speakerId)
  ) {
    wanted = { id: newest.speakerId, reason: "last_caption", since: newest.receivedAt };
  }
  const currentOk = current !== null && eligible(current);
  if (!wanted && currentOk) wanted = { id: current, reason: "kept", since: currentSince };
  if (!wanted) {
    const first = camerasOn.find(eligible);
    if (first !== undefined) wanted = { id: first, reason: "first_camera", since: now };
  }
  if (!wanted) return { id: null, reason: "none", pending: null };

  // Nobody on screen, the video vanished, or the wanted person is already there: no waiting.
  if (!currentOk || wanted.id === current) return { id: wanted.id, reason: wanted.reason, pending: null };

  const debounced = wanted.reason === "last_caption" || now - wanted.since >= FEATURE_SPEAK_DEBOUNCE_MS;
  const dwelled = now - currentSince >= FEATURE_MIN_DWELL_MS;
  if (debounced && dwelled) return { id: wanted.id, reason: wanted.reason, pending: null };

  const keep = pending && pending.id === wanted.id && pending.since === wanted.since;
  return {
    id: current,
    reason: "kept",
    pending: keep ? pending : { id: wanted.id, since: wanted.since },
  };
}
