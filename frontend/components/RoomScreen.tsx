"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ErrorBanner } from "@/components/ErrorBanner";
import { ParticipantList } from "@/components/ParticipantList";
import { PushToTalkButton } from "@/components/PushToTalkButton";
import { SubtitleList } from "@/components/SubtitleList";
import { blobToBase64 } from "@/lib/audio";
import { AudioQueue, createAudioPlayer, toDataUrl } from "@/lib/audioQueue";
import { BACKEND_HTTP_URL } from "@/lib/config";
import { buildTranscriptUrl } from "@/lib/transcriptUrl";
import type { RecordedAudio } from "@/lib/useRecorder";
import type { RoomApi } from "@/lib/useRoomSocket";

const STATUS_DOT = {
  open: "bg-sky-300",
  connecting: "bg-amber",
  closed: "bg-rose",
} as const;

const STATUS_TEXT = {
  open: "Connected",
  connecting: "Connecting",
  closed: "Offline",
} as const;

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
}: {
  roomId: string;
  room: RoomApi;
  selfId?: string | null;
  demo?: boolean;
  language: string;
  /** The participant ticked "Read translations aloud" on the join form. */
  tts?: boolean;
}) {
  const [confirmEnd, setConfirmEnd] = useState(false);
  const readAloud = useReadAloud(room, tts);
  const confirmTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (confirmTimer.current) clearTimeout(confirmTimer.current);
    },
    [],
  );

  async function onRecorded(audio: RecordedAudio) {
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
    // Placeholder: T-19 builds the full end-of-meeting screen with the transcript download.
    return (
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-5 px-5 py-10">
        <h1 className="text-4xl font-semibold tracking-tight">Meeting ended</h1>
        {room.summary ? (
          <>
            <p className="text-xl">{room.summary.text}</p>
            <ul className="list-disc pl-6 text-lg text-fog-dim">
              {room.summary.action_items.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-fog-dim">The summary will appear here.</p>
        )}
        <Link
          href="/"
          onClick={room.leave}
          className="flex min-h-11 w-fit items-center rounded-xl bg-[#7c3aed] px-6 font-semibold text-white hover:bg-violet"
        >
          Leave
        </Link>
      </main>
    );
  }

  return (
    <div className="flex h-dvh flex-col">
      <header className="border-b border-line bg-ink/70 px-5 py-3 backdrop-blur sm:px-8">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <Link href="/" onClick={room.leave} className="font-display text-xl font-semibold tracking-tight">
              {roomId}
            </Link>
            <span className="flex items-center gap-2 text-sm text-fog-dim">
              <span
                aria-hidden="true"
                className={`size-2 rounded-full ${STATUS_DOT[room.status]}`}
              />
              {STATUS_TEXT[room.status]}
              {demo ? (
                <span className="rounded border border-amber/60 px-1.5 text-xs text-amber">
                  demo
                </span>
              ) : null}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <ParticipantList participants={room.participants} selfId={selfId} />
            {tts ? (
              <button
                type="button"
                onClick={readAloud.toggleMute}
                aria-pressed={readAloud.muted}
                className="flex min-h-11 items-center rounded-xl border border-line px-4 text-sm font-semibold text-fog-dim transition-colors hover:border-fog/40 hover:text-fog"
              >
                {readAloud.muted ? "Unmute read-aloud" : "Mute read-aloud"}
              </button>
            ) : null}
            <a
              href={buildTranscriptUrl(BACKEND_HTTP_URL, roomId, language)}
              download
              className="flex min-h-11 items-center rounded-xl border border-line px-4 text-sm font-semibold text-fog-dim transition-colors hover:border-fog/40 hover:text-fog"
            >
              Download transcript
            </a>
          </div>
        </div>
      </header>

      <SubtitleList lines={room.lines} />

      <footer className="border-t border-line bg-ink/80 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:px-8">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-3">
          <ErrorBanner
            error={room.error}
            status={room.status}
            onDismiss={room.clearError}
            onReconnect={room.reconnect}
          />
          {readAloud.unavailable ? (
            <p
              role="status"
              className="rounded-lg border border-amber/60 bg-amber/10 px-4 py-2 text-sm text-amber"
            >
              Read aloud unavailable
            </p>
          ) : null}
          {/* Talk button in the centre (thumb reach on phones), End meeting out of the way. */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            <span aria-hidden="true" />
            <PushToTalkButton onRecorded={onRecorded} disabled={room.status !== "open"} />
            <button
              type="button"
              onClick={onEndClick}
              disabled={room.status !== "open"}
              className={
                "min-h-11 justify-self-end rounded-xl border px-3 text-sm font-semibold transition-colors disabled:opacity-40 " +
                (confirmEnd
                  ? "border-rose bg-rose/15 text-rose"
                  : "border-line text-fog-dim hover:border-fog/40 hover:text-fog")
              }
            >
              {confirmEnd ? "Tap again to end for everyone" : "End meeting"}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
