"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BrandMark } from "@/components/BrandMark";
import { ControlBar } from "@/components/ControlBar";
import { ErrorBanner } from "@/components/ErrorBanner";
import { LiveCaption } from "@/components/LiveCaption";
import { MeetingEndedPanel } from "@/components/MeetingEndedPanel";
import { MicControl } from "@/components/MicControl";
import { Stage } from "@/components/Stage";
import { initials, speakerTint } from "@/components/SpeakerChip";
import { TranscriptDrawer, type DrawerTab } from "@/components/TranscriptDrawer";
import { blobToBase64 } from "@/lib/audio";
import { AudioQueue, createAudioPlayer, toDataUrl } from "@/lib/audioQueue";
import { BACKEND_HTTP_URL } from "@/lib/config";
import { captionAnchorId, collectHighlights } from "@/lib/highlights";
import { buildInviteUrl } from "@/lib/invite";
import { languageLabel } from "@/lib/languages";
import { buildTranscriptUrl } from "@/lib/transcriptUrl";
import { useCaptionSize } from "@/lib/useCaptionSize";
import { useHandsFreeMic } from "@/lib/useHandsFreeMic";
import type { RecordedAudio } from "@/lib/useRecorder";
import type { RoomApi } from "@/lib/useRoomSocket";
import { useSpeakingIds } from "@/lib/useSpeakingIds";

const STATUS_TEXT = {
  open: "Live",
  connecting: "Connecting",
  closed: "Offline",
} as const;

const FLASH_MS = 1800;

/** Scrolls the transcript to one line and washes it amber for a moment (a highlight was clicked). */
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
    queueRef.current = new AudioQueue((src) =>
      // a clip the browser cannot play (the mock backend sends fake bytes) shows the toast
      player.play(src).catch(() => setUnavailable(true)),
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
    fresh.forEach((msg) => queue.enqueue(toDataUrl(msg)));
  }, [room.ttsQueue, enabled, muted]);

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

  return { muted, toggleMute, unavailable: enabled && !muted && unavailable };
}

export function RoomScreen({
  roomId,
  room,
  selfId,
  demo,
  language,
  tts = false,
  speakingIds: speakingOverride,
}: {
  roomId: string;
  room: RoomApi;
  selfId?: string | null;
  demo?: boolean;
  language: string;
  /** The participant ticked "Read translations aloud" on the join form. */
  tts?: boolean;
  /**
   * Participant ids that are talking right now. Leave it out and the room works it out itself
   * (your mic, plus the 2 s after each other person's latest caption: `lib/speaking`); pass the
   * set built from the server's `speaking` events (T-42) to replace that.
   */
  speakingIds?: ReadonlySet<string>;
}) {
  const router = useRouter();
  const [inviteCopied, setInviteCopied] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("transcript");
  const [showOriginal, setShowOriginal] = useState(true);
  const [captionSize, chooseCaptionSize] = useCaptionSize();
  const readAloud = useReadAloud(room, tts);
  const drawerButton = useRef<HTMLButtonElement>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function onRecorded(audio: RecordedAudio): Promise<void> {
    const b64 = await blobToBase64(audio.blob);
    room.sendUtterance(b64, audio.mimeType, audio.durationMs);
  }

  const mic = useHandsFreeMic(onRecorded, room.status !== "open");
  const speakingIds = useSpeakingIds({
    lines: room.lines,
    participants: room.participants,
    selfId,
    selfSpeaking: mic.phase === "listening" && mic.speaking,
    override: speakingOverride,
  });

  // Decisions, actions, questions and dates picked out of the captions as they arrive (T-34).
  const highlights = useMemo(
    () => collectHighlights(room.lines, room.participants.map((p) => p.name)),
    [room.lines, room.participants],
  );
  const marks = useMemo(() => new Map(highlights.map((h) => [h.lineId, h.kind])), [highlights]);
  const selfName =
    room.participants.find((p) => p.participant_id === selfId)?.name ??
    room.lines.find((l) => l.own)?.speakerName;

  useEffect(
    () => () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
      if (flashTimer.current) clearTimeout(flashTimer.current);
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

  const closeDrawer = useCallback(() => {
    setDrawerOpen(false);
    requestAnimationFrame(() => drawerButton.current?.focus({ preventScroll: true }));
  }, []);

  function onSelectHighlight(lineId: string) {
    setDrawerTab("transcript");
    // The transcript tab mounts first; the line exists a moment later.
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => showCaption(lineId), 80);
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
  const listening = mic.phase === "listening";
  const shown = room.participants.slice(0, 4);

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <header className="flex h-14 shrink-0 items-center gap-3 px-4 sm:h-16 sm:px-6">
        <BrandMark className="size-7 shrink-0 max-sm:hidden" />
        <h1 className="min-w-0 truncate font-display text-xl font-semibold leading-none tracking-tight sm:text-2xl">
          {roomId}
        </h1>
        <span
          className={
            "flex shrink-0 items-center gap-2 rounded-full px-3 py-1 text-sm font-bold " +
            (live ? "bg-amber/12 text-amber" : room.status === "connecting" ? "bg-raised text-soft" : "bg-danger/15 text-danger")
          }
        >
          <span aria-hidden="true" className={`size-2 rounded-full bg-current ${live ? "live-dot" : ""}`} />
          {STATUS_TEXT[room.status]}
        </span>
        {demo ? (
          <span className="shrink-0 rounded-full border border-line px-2.5 py-0.5 text-sm font-bold text-muted max-sm:hidden">
            Demo
          </span>
        ) : null}

        <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
          <span className="flex items-center gap-2.5 rounded-full bg-surface py-1 pl-1.5 pr-3.5 ring-1 ring-inset ring-line">
            <span aria-hidden="true" className="flex -space-x-1">
              {shown.map((p) => {
                const t = speakerTint(p.name, p.participant_id === selfId);
                return (
                  <span
                    key={p.participant_id}
                    data-tint={t}
                    className="flex size-7 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--tint,var(--amber))_26%,#1e1f21)] font-display text-xs font-semibold text-[var(--tint,var(--amber))] ring-2 ring-[var(--surface)] [&[data-tint=rose]]:[--tint:var(--rose)] [&[data-tint=sand]]:[--tint:var(--sand)] [&[data-tint=sky]]:[--tint:var(--sky)]"
                  >
                    {initials(p.name)}
                  </span>
                );
              })}
            </span>
            <span className="text-base font-bold tabular-nums text-fg">
              {room.participants.length}
              <span className="sr-only"> in the room</span>
            </span>
          </span>
          <span className="hidden items-center gap-2 rounded-full bg-surface px-3.5 py-2 text-base ring-1 ring-inset ring-line sm:flex">
            <span className="text-muted">You read</span>
            <span className="font-bold text-fg">{languageLabel(language)}</span>
          </span>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <main className="flex min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 pb-3">
            <Stage
              participants={room.participants}
              selfId={selfId}
              speakingIds={speakingIds}
              mic={{ on: listening, subscribeLevel: mic.subscribeLevel }}
              onInvite={onCopyInvite}
              inviteCopied={inviteCopied}
            />
          </div>

          <LiveCaption
            lines={room.lines}
            marks={marks}
            size={captionSize}
            showOriginal={showOriginal}
            empty={
              <div className="caption-box rounded-[1.375rem] px-6 py-5 text-center">
                <p className="text-xl font-bold text-fg sm:text-2xl">
                  {listening ? "Listening. Say something." : "Nobody has spoken yet"}
                </p>
                <p className="mt-1 text-base text-muted">
                  {listening
                    ? "Your words appear here, and everyone reads them in their own language."
                    : "Tap the microphone or press Space, then speak. Everyone reads you in their language."}
                </p>
              </div>
            }
          />

          <div className="px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-6 sm:pb-5">
            <div className="mx-auto mb-3 flex w-full max-w-xl flex-col gap-2 empty:hidden">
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
            </div>
            <ControlBar
              mic={<MicControl mic={mic} disabled={!live} />}
              captionSize={captionSize}
              onCaptionSize={chooseCaptionSize}
              showOriginal={showOriginal}
              onShowOriginal={setShowOriginal}
              drawerOpen={drawerOpen}
              onToggleDrawer={() => (drawerOpen ? closeDrawer() : setDrawerOpen(true))}
              drawerButtonRef={drawerButton}
              highlightCount={highlights.length}
              inviteCopied={inviteCopied}
              onInvite={onCopyInvite}
              tts={tts}
              readAloudMuted={readAloud.muted}
              onToggleReadAloud={readAloud.toggleMute}
              canLeave={live}
              onLeave={() => {
                room.leave();
                router.push("/");
              }}
              onEnd={room.endMeeting}
            />
          </div>
        </main>

        {drawerOpen ? (
          <TranscriptDrawer
            lines={room.lines}
            marks={marks}
            highlights={highlights}
            selfName={selfName}
            transcriptUrl={transcriptUrl}
            tab={drawerTab}
            onTab={setDrawerTab}
            onClose={closeDrawer}
            onSelectHighlight={onSelectHighlight}
          />
        ) : null}
      </div>
    </div>
  );
}
