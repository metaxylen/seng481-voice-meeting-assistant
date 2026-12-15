"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { BrandMark } from "@/components/BrandMark";
import { ErrorBanner } from "@/components/ErrorBanner";
import { HighlightsRail, HighlightsStrip } from "@/components/Highlights";
import { MeetingEndedPanel } from "@/components/MeetingEndedPanel";
import { ParticipantList } from "@/components/ParticipantList";
import { MicControl } from "@/components/MicControl";
import { SpeakingIndicator } from "@/components/SpeakingIndicator";
import { SubtitleList } from "@/components/SubtitleList";
import { blobToBase64 } from "@/lib/audio";
import { AudioQueue, createAudioPlayer, toDataUrl } from "@/lib/audioQueue";
import { BACKEND_HTTP_URL } from "@/lib/config";
import { dubbingVolume, voiceLabel } from "@/lib/dubbing";
import { captionAnchorId, collectHighlights } from "@/lib/highlights";
import { buildInviteUrl } from "@/lib/invite";
import { languageLabel } from "@/lib/languages";
import { buildTranscriptUrl } from "@/lib/transcriptUrl";
import type { RecordedAudio } from "@/lib/useRecorder";
import type { RoomApi } from "@/lib/useRoomSocket";

const STATUS_DOT = {
  open: "bg-sky",
  connecting: "bg-amber",
  closed: "bg-danger",
} as const;

const STATUS_TEXT = {
  open: "Connected",
  connecting: "Connecting",
  closed: "Offline",
} as const;

// Quiet secondary actions in the top bar; the mic is the only loud control.
const quietButton =
  "flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full border border-line px-3 text-base " +
  "font-bold text-soft transition-colors hover:border-muted hover:bg-raised hover:text-fg md:px-4";

const FLASH_MS = 1800;

/** Scrolls the captions to one line and washes it amber for a moment (a highlight was clicked). */
function showCaption(lineId: string) {
  const el = document.getElementById(captionAnchorId(lineId));
  if (!el) return;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
  el.focus({ preventScroll: true });
  el.classList.remove("caption-flash");
  void el.offsetWidth; // restart the animation when the same line is picked twice
  el.classList.add("caption-flash");
  window.setTimeout(() => el.classList.remove("caption-flash"), FLASH_MS);
}

/** No tts_audio this long after a translation means read-aloud is not working (T-25). */
const TTS_WAIT_MS = 10_000;
const TOAST_MS = 5000;

/**
 * Read-aloud for a participant who joined with `tts` (T-25): hands new `ttsQueue` clips to an
 * AudioQueue, offers Mute, and returns whether to show the "Read aloud unavailable" toast.
 */
function useReadAloud(room: RoomApi, enabled: boolean) {
  const [muted, setMuted] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  // Dubbing (T-45): the utterance being read aloud now, for the badge on its caption.
  const [nowPlaying, setNowPlaying] = useState<string | null>(null);
  const playerRef = useRef<ReturnType<typeof createAudioPlayer> | null>(null);
  const queueRef = useRef<AudioQueue | null>(null);
  // ttsQueue only grows, so remember how many clips were already handed to the AudioQueue.
  const handedOver = useRef(0);
  const audioCount = room.ttsQueue.length;
  const translatedCount = room.lines.filter((l) => !l.own && l.sourceText !== undefined).length;
  const audioCountRef = useRef(audioCount);

  useEffect(() => {
    audioCountRef.current = audioCount;
  }, [audioCount]);

  useEffect(() => {
    if (!enabled) return;
    const player = createAudioPlayer();
    playerRef.current = player;
    queueRef.current = new AudioQueue(
      (src) =>
        // a clip the browser cannot play (the mock backend sends fake bytes) shows the toast
        player.play(src).catch(() => setUnavailable(true)),
      setNowPlaying,
    );
    return () => {
      queueRef.current?.clear();
      player.stop();
    };
  }, [enabled]);

  useEffect(() => {
    const queue = queueRef.current;
    const fresh = room.ttsQueue.slice(handedOver.current);
    handedOver.current = room.ttsQueue.length;
    if (!enabled || muted || !queue) return;
    fresh.forEach((msg) => queue.enqueue(toDataUrl(msg), msg.utterance_id));
  }, [room.ttsQueue, enabled, muted]);

  // Ducking (T-45): while someone else is talking live, the dubbed voice steps back.
  const othersSpeaking = room.speakers.length > 0;
  useEffect(() => {
    playerRef.current?.duck(dubbingVolume(othersSpeaking));
  }, [othersSpeaking, enabled]);

  // Only translated lines get audio (the server skips untranslated same-language text).
  useEffect(() => {
    if (!enabled || muted || translatedCount === 0) return;
    const audioAtStart = audioCountRef.current;
    const id = setTimeout(() => {
      if (audioCountRef.current === audioAtStart) setUnavailable(true);
    }, TTS_WAIT_MS);
    return () => clearTimeout(id);
  }, [translatedCount, enabled, muted]);

  useEffect(() => {
    if (!unavailable) return;
    const id = setTimeout(() => setUnavailable(false), TOAST_MS);
    return () => clearTimeout(id);
  }, [unavailable]);

  function toggleMute() {
    if (!muted) {
      queueRef.current?.clear();
      playerRef.current?.stop();
    }
    setMuted(!muted);
  }

  const nowPlayingVoice = nowPlaying
    ? room.ttsQueue.find((m) => m.utterance_id === nowPlaying)?.voice
    : undefined;
  const dubbing =
    enabled && !muted && nowPlaying ? { lineId: nowPlaying, label: voiceLabel(nowPlayingVoice) } : null;

  return { muted, toggleMute, unavailable: enabled && !muted && unavailable, dubbing };
}

export function RoomScreen({
  roomId,
  room,
  selfId,
  demo,
  language,
  tts = false,
}: {
  roomId: string;
  room: RoomApi;
  selfId?: string | null;
  demo?: boolean;
  language: string;
  /** The participant ticked "Read translations aloud" on the join form. */
  tts?: boolean;
}) {
  const router = useRouter();
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [inviteCopied, setInviteCopied] = useState(false);
  const readAloud = useReadAloud(room, tts);
  // Decisions, actions, questions and dates picked out of the captions as they arrive (T-34).
  const highlights = useMemo(
    () => collectHighlights(room.lines, room.participants.map((p) => p.name)),
    [room.lines, room.participants],
  );
  const marks = useMemo(() => new Map(highlights.map((h) => [h.lineId, h.kind])), [highlights]);
  // Who is talking (T-42): a live ring on their chip in the participant list.
  const speakingIds = useMemo(
    () => new Set(room.speakers.map((s) => s.participantId)),
    [room.speakers],
  );
  const selfName =
    room.participants.find((p) => p.participant_id === selfId)?.name ??
    room.lines.find((l) => l.own)?.speakerName;
  const confirmTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (confirmTimer.current) clearTimeout(confirmTimer.current);
      if (copyTimer.current) clearTimeout(copyTimer.current);
    },
    [],
  );

  async function onCopyInvite() {
    if (typeof window === "undefined") return;
    const url = buildInviteUrl(window.location.origin, roomId, Boolean(demo));
    try {
      await navigator.clipboard.writeText(url);
      setInviteCopied(true);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setInviteCopied(false), 2000);
    } catch {
      // Clipboard blocked in restricted contexts: fail quietly without disrupting the room.
    }
  }

  async function onRecorded(audio: RecordedAudio): Promise<void> {
    const b64 = await blobToBase64(audio.blob);
    room.sendUtterance(b64, audio.mimeType, audio.durationMs);
  }

  function onEndClick() {
    if (!confirmEnd) {
      setConfirmEnd(true);
      confirmTimer.current = setTimeout(() => setConfirmEnd(false), 4000);
      return;
    }
    if (confirmTimer.current) clearTimeout(confirmTimer.current);
    setConfirmEnd(false);
    room.endMeeting();
  }

  if (room.ended) {
    return (
      <MeetingEndedPanel
        roomId={roomId}
        lines={room.lines}
        participants={room.participants}
        language={language}
        summary={room.summary}
        transcriptUrl={buildTranscriptUrl(BACKEND_HTTP_URL, roomId, language)}
        onLeave={() => {
          room.leave();
          router.push("/");
        }}
      />
    );
  }

  const transcriptUrl = buildTranscriptUrl(BACKEND_HTTP_URL, roomId, language);
  const live = room.status === "open";

  return (
    <div className="flex h-dvh flex-col">
      <header className="relative z-10 border-b border-line/70 bg-page">
        <div className="flex h-14 items-center gap-3 px-4 sm:h-16 sm:gap-4 sm:px-6">
          <Link
            href="/"
            onClick={room.leave}
            className="flex min-h-11 min-w-0 shrink items-center gap-2.5 rounded-md"
          >
            <BrandMark className="size-7 shrink-0 max-sm:hidden" />
            <span className="truncate whitespace-nowrap font-display text-xl font-semibold leading-none tracking-tight sm:text-2xl">
              {roomId}
            </span>
          </Link>
          <span
            className={
              "flex shrink-0 items-center gap-2 rounded-full border px-2.5 py-1 font-display text-xs font-semibold uppercase tracking-[0.14em] sm:text-sm " +
              (live ? "border-amber/40 text-amber" : "border-line text-muted")
            }
          >
            <span
              aria-hidden="true"
              className={`size-2 rounded-full ${live ? "live-dot bg-amber" : STATUS_DOT[room.status]}`}
            />
            <span className={live ? "max-sm:sr-only" : ""}>{STATUS_TEXT[room.status]}</span>
            {live ? (
              <span aria-hidden="true" className="sm:hidden">
                Live
              </span>
            ) : null}
          </span>
          {demo ? (
            <span className="shrink-0 rounded-md max-sm:hidden border border-line px-1.5 py-0.5 font-display text-xs font-semibold uppercase tracking-[0.14em] text-muted sm:text-sm">
              demo
            </span>
          ) : null}

          <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
            <div className="lg:hidden">
              <ParticipantList
                participants={room.participants}
                selfId={selfId}
                variant="stack"
                speakingIds={speakingIds}
              />
            </div>
            <span aria-hidden="true" className="mx-1 hidden h-6 w-px bg-line sm:block lg:hidden" />
            <button
              type="button"
              onClick={onCopyInvite}
              aria-label={inviteCopied ? "Invite link copied" : "Copy invite link"}
              className={
                quietButton +
                (inviteCopied ? " border-amber/60 text-amber hover:border-amber hover:text-amber" : "")
              }
            >
              {inviteCopied ? <CheckIcon /> : <LinkIcon />}
              <span className="max-md:sr-only">{inviteCopied ? "Copied" : "Copy invite"}</span>
            </button>
            {tts ? (
              <button
                type="button"
                onClick={readAloud.toggleMute}
                aria-pressed={readAloud.muted}
                className={quietButton}
              >
                <SpeakerIcon muted={readAloud.muted} />
                <span className="max-md:sr-only">
                  {readAloud.muted ? "Unmute read-aloud" : "Mute read-aloud"}
                </span>
              </button>
            ) : null}
            <a href={transcriptUrl} download className={quietButton}>
              <DownloadIcon />
              <span className="max-md:sr-only">Download transcript</span>
            </a>
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <SubtitleList lines={room.lines} marks={marks} dubbing={readAloud.dubbing} />
          <SpeakingIndicator speakers={room.speakers} selfId={selfId ?? null} />
          <footer className="px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 sm:px-6 sm:pb-5">
            <div className="mx-auto flex w-full max-w-4xl flex-col gap-3">
              <ErrorBanner
                error={room.error}
                status={room.status}
                onDismiss={room.clearError}
                onReconnect={room.reconnect}
              />
              {readAloud.unavailable ? (
                <p
                  role="status"
                  className="rounded-lg border border-line border-l-4 border-l-amber bg-raised px-4 py-2 text-base text-fg"
                >
                  Read aloud unavailable
                </p>
              ) : null}
              <div className="lg:hidden">
                <HighlightsStrip highlights={highlights} onSelect={showCaption} selfName={selfName} />
              </div>
              {/* Control dock, like the bar at the bottom of a video call: who you are, the mic in
                  the middle (thumb reach on phones), End meeting out of the way on the right. */}
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-[2rem] border border-line bg-surface px-3 py-3 shadow-[0_-1px_0_rgb(255_255_255/0.03)] sm:gap-4 sm:px-6">
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="hidden size-11 shrink-0 items-center justify-center rounded-full bg-raised font-display text-base font-semibold text-fg sm:flex"
                  >
                    {language.toUpperCase()}
                  </span>
                  <p className="hidden min-w-0 text-base leading-snug text-muted md:block">
                    <span className="block font-bold text-fg">
                      You speak {languageLabel(language)}
                    </span>
                    Everyone reads you in theirs
                  </p>
                </div>
                {/* MIC SLOT: the hands-free mic toggle renders here (see the contract in the
                    W3 report). It is centred, 96 px or more, and owns its own status text. */}
                <div data-slot="mic-control" className="flex justify-center">
                  <MicControl
                    onRecorded={onRecorded}
                    disabled={room.status !== "open"}
                    onSpeakingChange={room.setSpeaking}
                  />
                </div>
                <button
                  type="button"
                  onClick={onEndClick}
                  disabled={room.status !== "open"}
                  className={
                    // Phones: a round icon with its words underneath. Wider screens: a pill.
                    "flex min-h-11 flex-col items-center gap-1 justify-self-end text-center text-sm font-bold leading-tight transition-colors " +
                    "sm:flex-row sm:gap-2 sm:rounded-full sm:border sm:px-5 sm:text-left sm:text-base " +
                    "disabled:cursor-not-allowed disabled:opacity-50 " +
                    (confirmEnd
                      ? "text-danger sm:border-danger sm:bg-danger/10 sm:py-2"
                      : "text-soft hover:text-danger sm:border-line sm:hover:border-danger/60")
                  }
                >
                  <span
                    aria-hidden="true"
                    className={
                      "flex size-11 items-center justify-center rounded-full border sm:size-auto sm:border-0 sm:bg-transparent " +
                      (confirmEnd ? "border-danger bg-danger/15" : "border-line bg-raised")
                    }
                  >
                    <EndIcon />
                  </span>
                  <span className={confirmEnd ? "max-w-[6.5rem] sm:max-w-[11rem]" : "whitespace-nowrap"}>
                    {confirmEnd ? "Tap again to end for everyone" : "End meeting"}
                  </span>
                </button>
              </div>
            </div>
          </footer>
        </div>

        {/* Wide screens: who is here and what you read, in a slim rail beside the captions. */}
        <aside
          aria-label="Room details"
          className="hidden w-80 shrink-0 flex-col gap-8 overflow-y-auto border-l border-line/70 bg-surface/50 px-6 py-6 lg:flex xl:w-96"
        >
          <section className="flex flex-col gap-1">
            <h2 className="flex items-baseline justify-between font-display text-sm font-semibold uppercase tracking-[0.16em] text-muted">
              In the room
              <span className="tabular-nums">{room.participants.length}</span>
            </h2>
            {room.participants.length > 0 ? (
              <ParticipantList
                participants={room.participants}
                selfId={selfId}
                variant="rail"
                speakingIds={speakingIds}
              />
            ) : (
              <p className="py-3 text-base text-muted">Waiting for people to join&hellip;</p>
            )}
          </section>
          <HighlightsRail highlights={highlights} onSelect={showCaption} selfName={selfName} />
          <section className="flex flex-col gap-3">
            <h2 className="font-display text-sm font-semibold uppercase tracking-[0.16em] text-muted">
              Your captions
            </h2>
            <dl className="flex flex-col divide-y divide-line/70 rounded-xl border border-line bg-page/60">
              <div className="flex items-center justify-between px-4 py-3">
                <dt className="text-base text-muted">Shown in</dt>
                <dd className="text-base font-bold text-fg">{languageLabel(language)}</dd>
              </div>
              <div className="flex items-center justify-between px-4 py-3">
                <dt className="text-base text-muted">Lines so far</dt>
                <dd className="font-display text-xl font-semibold tabular-nums text-fg">
                  {room.lines.length}
                </dd>
              </div>
            </dl>
          </section>
        </aside>
      </div>

    </div>
  );
}

function LinkIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8.5 11.5a3.5 3.5 0 0 0 5 0l2-2a3.5 3.5 0 0 0-5-5l-1 1" />
      <path d="M11.5 8.5a3.5 3.5 0 0 0-5 0l-2 2a3.5 3.5 0 0 0 5 5l1-1" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4.5 10.5 8 14l7.5-8" />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 3v10M6 9l4 4 4-4M4 16h12" />
    </svg>
  );
}

function EndIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4 shrink-0" fill="currentColor">
      <rect x="4" y="4" width="12" height="12" rx="2.5" />
    </svg>
  );
}

function SpeakerIcon({ muted }: { muted: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 8v4h3l4 3V5L6 8H3z" />
      {muted ? <path d="M13.5 8l4 4M17.5 8l-4 4" /> : <path d="M13.5 7.5a3.5 3.5 0 0 1 0 5M15.5 5a7 7 0 0 1 0 10" />}
    </svg>
  );
}
