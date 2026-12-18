// Live voice between speakers: the pure rules (who connects to whom, what is sent, how loud it
// plays). No WebRTC and no React here; voiceMesh.ts and useVoiceMesh.ts use these.
import type { RtcServerEvent } from "@/lib/rtc/contract";
import { compareParticipantIds, isPolite } from "@/lib/rtc/participantOrder";

/** A room has at most this many speakers (backend `max_participants`), so at most 5 links each. */
export const MAX_VOICE_SPEAKERS = 6;
/** The live voice steps back to this share of the volume while a read-aloud clip plays. */
export const DUCKED_VOLUME = 0.25;

/** True for the offer, answer and candidate of a live-voice connection (not camera video). */
export function isVoiceEvent(event: RtcServerEvent): boolean {
  return (event.type === "rtc_offer" || event.type === "rtc_answer" || event.type === "rtc_ice") && event.channel === "voice";
}

/**
 * The speakers `selfId` keeps a voice link with: every other speaker, camera on or off, oldest id
 * first, so that when a room is somehow over the limit every browser keeps the same people.
 */
export function voicePeers(selfId: string, participantIds: readonly string[]): string[] {
  const others = [...new Set(participantIds)].filter((id) => id !== selfId);
  others.sort(compareParticipantIds);
  const mine = [selfId, ...others].sort(compareParticipantIds).slice(0, MAX_VOICE_SPEAKERS);
  return mine.includes(selfId) ? others.filter((id) => mine.includes(id)) : [];
}

/** Exactly one side of a pair makes the offer (the one with the smaller id): no collisions. */
export function makesOffer(selfId: string, remoteId: string): boolean {
  return isPolite(selfId, remoteId);
}

/**
 * The microphone track to send: the live audio track of the mic stream while the mic is on, and
 * nothing at all (a muted line) when the mic is off or the stream has ended.
 */
export function micTrackToSend(
  stream: { getAudioTracks(): readonly MediaStreamTrack[] } | null,
): MediaStreamTrack | null {
  if (!stream) return null;
  return stream.getAudioTracks().find((track) => track.readyState === "live") ?? null;
}

/** Playback volume of the remote voices: 0 when "Hear voices" is off, ducked during a dub. */
export function voiceVolume(hear: boolean, ducked: boolean): number {
  if (!hear) return 0;
  return ducked ? DUCKED_VOLUME : 1;
}

/**
 * The DTLS fingerprint of an offer. A new RTCPeerConnection has a new one, an ICE restart keeps
 * it: a different fingerprint means the other side rebuilt its connection.
 */
export function fingerprintOf(sdp: string): string | null {
  const match = /^a=fingerprint:(\S+ \S+)/m.exec(sdp);
  return match ? match[1] : null;
}
