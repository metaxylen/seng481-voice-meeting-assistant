"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ErrorBanner } from "@/components/ErrorBanner";
import { MeetingEndedPanel } from "@/components/MeetingEndedPanel";
import { ParticipantList } from "@/components/ParticipantList";
import { PushToTalkButton } from "@/components/PushToTalkButton";
import { SubtitleList } from "@/components/SubtitleList";
import { blobToBase64 } from "@/lib/audio";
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

export function RoomScreen({
  roomId,
  room,
  selfId,
  demo,
  language,
}: {
  roomId: string;
  room: RoomApi;
  selfId?: string | null;
  demo?: boolean;
  language: string;
}) {
  const router = useRouter();
  const [confirmEnd, setConfirmEnd] = useState(false);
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
    return (
      <MeetingEndedPanel
        summary={room.summary}
        transcriptUrl={buildTranscriptUrl(BACKEND_HTTP_URL, roomId, language)}
        onLeave={() => {
          room.leave();
          router.push("/");
        }}
      />
    );
  }

  return (
    <div className="flex h-dvh flex-col">
      <header className="border-b border-line bg-ink/70 px-5 py-3 backdrop-blur sm:px-8">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <Link href="/" onClick={room.leave} className="text-xl font-semibold tracking-tight">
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
          <div className="flex items-center justify-between gap-3">
            <PushToTalkButton onRecorded={onRecorded} disabled={room.status !== "open"} />
            <button
              type="button"
              onClick={onEndClick}
              disabled={room.status !== "open"}
              className={
                "min-h-11 rounded-xl border px-4 text-sm font-semibold transition-colors disabled:opacity-40 " +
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
