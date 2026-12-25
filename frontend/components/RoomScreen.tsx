"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { AssistantPanel, type AssistantMode } from "@/components/AssistantPanel";
import { BrandMark } from "@/components/BrandMark";
import { ErrorBanner } from "@/components/ErrorBanner";
import { MeetingEndedPanel } from "@/components/MeetingEndedPanel";
import { MicControl, MicStatus } from "@/components/MicControl";
import { speakerTint } from "@/components/SpeakerChip";
import { CameraButton, CameraNote } from "@/components/cinema/CameraButton";
import { CaptionStage } from "@/components/cinema/CaptionStage";
import { ControlDock } from "@/components/cinema/ControlDock";
import { EndDialog } from "@/components/cinema/EndDialog";
import { LiveStatusPill } from "@/components/cinema/LiveStatusPill";
import { ShortcutsModal } from "@/components/cinema/ShortcutsModal";
import { CheckIcon, LinkIcon, PeopleIcon, SpeakerIcon, VoicesIcon } from "@/components/cinema/icons";
import { ChatPanel } from "@/components/cinema/ChatPanel";
import { PEOPLE_OPENER, PeoplePanel } from "@/components/cinema/PeoplePanel";
import { VoiceAudio } from "@/components/VoiceAudio";
import { PeopleRow } from "@/components/cinema/PeopleRow";
import { TranscriptDrawer } from "@/components/cinema/TranscriptDrawer";
import { VideoGrid } from "@/components/cinema/VideoGrid";
import { TINT_VAR } from "@/components/cinema/tint";
import "@/app/cinema.css";
import "@/app/camera.css";
import { blobToBase64 } from "@/lib/audio";
import { DEMO_ROOM_ID } from "@/lib/session";
import { AudioQueue, createAudioPlayer, pendingClips, toDataUrl, unlockAudio } from "@/lib/audioQueue";
import { hasFreshNotes } from "@/lib/assistant";
import { useAssistantMinimised, useCardLayout } from "@/lib/useAssistantCard";
import "@/app/assistant.css";
import "@/app/people-panel.css";
import "@/app/chat.css";
import { cameraButtonModel } from "@/lib/cameraButton";
import { buildTiles } from "@/lib/cameraTiles";
import { BACKEND_HTTP_URL } from "@/lib/config";
import { dubbingVolume, voiceLabel } from "@/lib/dubbing";
import { collectHighlights } from "@/lib/highlights";
import { buildInviteUrl } from "@/lib/invite";
import { diffParticipants, type PresenceToast } from "@/lib/participantToasts";
import { buildTranscriptUrl } from "@/lib/transcriptUrl";
import { nextJoinTimes, peopleRows } from "@/lib/peoplePanel";
import { isInteractiveTarget, resolveShortcut, topmostLayer } from "@/lib/roomShortcuts";
import type { CameraStatus } from "@/lib/rtc/contract";
import { useRoomCamera, useRoomCameraPeople } from "@/lib/rtc/cameraProvider";
import { useVoiceMesh } from "@/lib/rtc/useVoiceMesh";
import { useCaptionSize } from "@/lib/useCaptionSize";
import { useHandsFreeMic } from "@/lib/useHandsFreeMic";
import type { RecordedAudio } from "@/lib/useRecorder";
import type { RoomApi } from "@/lib/useRoomSocket";
import { useSpeakingIds } from "@/lib/useSpeakingIds";

/** Camera states that explain themselves in the note above the dock (T-50). */
const CAMERA_PROBLEMS: readonly CameraStatus[] = ["denied", "unavailable", "busy", "limit"];

const STATUS_TEXT = {
  open: "Live",
  connecting: "Connecting",
  closed: "Offline",
} as const;

/** No tts_audio this long after a translation means read-aloud is not working (T-25). */
const TTS_WAIT_MS = 10_000;
const TOAST_MS = 5000;
/** A "Mark joined" pill stays this long. */
const PRESENCE_TOAST_MS = 3000;

/**
 * Read-aloud for a participant who joined with `tts` (T-25): hands new `ttsQueue` clips to an
 * AudioQueue, offers Mute, and returns whether to show the "Read aloud unavailable" toast.
 */
function useReadAloud(room: RoomApi, initial: boolean) {
  // Read-aloud can be switched on or off any time (the header button); it starts as joined.
  const [enabled, setEnabled] = useState(initial);
  const muted = !enabled;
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
  }, []);

  // Direct-join visitors start with read-aloud on: their first click anywhere unlocks audio.
  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);

  useEffect(() => {
    const queue = queueRef.current;
    const fresh = room.ttsQueue.slice(handedOver.current);
    handedOver.current = room.ttsQueue.length;
    if (!enabled || !queue) return;
    const clips = pendingClips(fresh);
    // The voice must say what the newest caption says: clips still waiting are older, drop them.
    if (clips.length > 0) queue.clear();
    clips.forEach((msg) => queue.enqueue(toDataUrl(msg), msg.utterance_id));
  }, [room.ttsQueue, enabled]);

  // Ducking (T-45): while someone else is talking live, the dubbed voice steps back.
  const othersSpeaking = room.speakers.length > 0;
  useEffect(() => {
    playerRef.current?.duck(dubbingVolume(othersSpeaking));
  }, [othersSpeaking]);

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
    if (enabled) {
      queueRef.current?.clear();
      playerRef.current?.stop();
    } else {
      unlockAudio(); // this click is the user gesture browsers want before they play sound
    }
    // Clips that arrived while it was off are old news: only later ones are read.
    handedOver.current = room.ttsQueue.length;
    room.setTts(!enabled);
    setEnabled(!enabled);
  }

  const nowPlayingVoice = nowPlaying
    ? room.ttsQueue.find((m) => m.utterance_id === nowPlaying)?.voice
    : undefined;
  const dubbing =
    enabled && !muted && nowPlaying ? { lineId: nowPlaying, label: voiceLabel(nowPlayingVoice) } : null;

  return { muted, toggleMute, unavailable: enabled && !muted && unavailable, dubbing };
}

type ReadAloud = ReturnType<typeof useReadAloud>;

/**
 * Small "Mark joined" / "Lena left" pills (B3). The first list after connecting only sets the
 * baseline, you are never named, and a lost connection forgets the baseline so the list that
 * comes back after a reconnect does not toast everyone.
 */
function usePresenceToasts(room: RoomApi, selfId?: string | null) {
  const [toasts, setToasts] = useState<PresenceToast[]>([]);
  const [seen, setSeen] = useState<{ list: RoomApi["participants"] | null; status: RoomApi["status"] }>({
    list: null,
    status: room.status,
  });
  const nextId = useRef(0);
  if (seen.status !== room.status) {
    setSeen({ list: null, status: room.status });
  } else if (seen.list !== room.participants && room.status === "open") {
    const fresh = diffParticipants(seen.list, room.participants, selfId);
    setSeen({ list: room.participants, status: room.status });
    if (fresh.length > 0) {
      setToasts((prev) => [...prev, ...fresh.map((t) => ({ ...t, id: nextId.current++ }))].slice(-2));
    }
  }
  const first = toasts[0]?.id;
  useEffect(() => {
    if (first === undefined) return;
    const timer = setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== first)), PRESENCE_TOAST_MS);
    return () => clearTimeout(timer);
  }, [first, toasts.length]);
  return toasts;
}

function PresenceToasts({ toasts }: { toasts: PresenceToast[] }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none absolute inset-x-0 bottom-[calc(8.5rem+env(safe-area-inset-bottom))] z-30 flex flex-col items-center gap-2 px-3 sm:bottom-40"
    >
      {toasts.map((t) => (
        <span
          key={t.id}
          data-testid="presence-toast"
          className="panel-up glass glass-solid flex max-w-full items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold text-fg shadow-[0_10px_30px_rgb(0_0_0/0.45)]"
        >
          <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${t.kind === "joined" ? "bg-amber" : "bg-muted"}`} />
          <span className="truncate">
            {t.name} {t.kind}
          </span>
        </span>
      ))}
    </div>
  );
}

export function RoomScreen({
  roomId,
  room,
  selfId,
  demo,
  language,
  tts = false,
  startCamera = false,
  startMic = false,
  speakingIds,
}: {
  roomId: string;
  room: RoomApi;
  selfId?: string | null;
  demo?: boolean;
  language: string;
  /** The participant ticked "Read translations aloud" on the join form. */
  tts?: boolean;
  /** The ready page's choice (T-57): open the camera / start listening once the room is joined. */
  startCamera?: boolean;
  startMic?: boolean;
  /**
   * Who is talking right now, by participant id. Leave it out: the room builds it from the real
   * `speaking` events and your mic (`lib/useSpeakingIds.ts`). Pass a set to force one (tests).
   */
  speakingIds?: ReadonlySet<string>;
}) {
  const router = useRouter();
  const readAloud = useReadAloud(room, tts);

  if (room.ended) {
    return (
      <MeetingEndedPanel
        roomId={roomId}
        lines={room.lines}
        participants={room.participants}
        language={language}
        summary={room.summary}
        transcriptUrl={buildTranscriptUrl(BACKEND_HTTP_URL, roomId, language)}
        subtitleUrls={{
          srt: buildTranscriptUrl(BACKEND_HTTP_URL, roomId, language, "srt"),
          vtt: buildTranscriptUrl(BACKEND_HTTP_URL, roomId, language, "vtt"),
        }}
        onLeave={() => {
          room.leave();
          router.push("/");
        }}
      />
    );
  }

  return (
    <CinemaRoom
      roomId={roomId}
      room={room}
      selfId={selfId}
      demo={demo}
      language={language}
      readAloud={readAloud}
      startCamera={startCamera}
      startMic={startMic}
      speakingOverride={speakingIds}
    />
  );
}

/** Slim top line: the room, whether it is live, how many are in it, and the invite. */
function TopLine({
  roomId,
  demo,
  status,
  reconnecting = false,
  people,
  inviteCopied,
  onInvite,
  onLeave,
  readAloud,
  voices,
  isSpeaking,
  peopleOpen,
  onPeople,
  startedAt,
}: {
  roomId: string;
  demo?: boolean;
  status: RoomApi["status"];
  reconnecting?: boolean;
  /** Room start in Unix seconds (T-48); null counts from when this screen opened. */
  startedAt: number | null;
  people: number;
  inviteCopied: boolean;
  onInvite: () => void;
  onLeave: () => void;
  /** The read-aloud button: always there in a live room, on or off (muted). */
  readAloud?: { muted: boolean; toggle: () => void };
  /** The "Hear voices" switch: the other speakers' live voices (off for in-person demos). */
  voices?: { hear: boolean; toggle: () => void };
  isSpeaking?: boolean;
  /** The people panel (T-59): the head count opens it. */
  peopleOpen?: boolean;
  onPeople?: () => void;
}) {
  const live = status === "open";
  return (
    <header className="relative z-10 flex h-14 items-center gap-2.5 px-3 sm:h-16 sm:gap-3 sm:px-6">
      <Link href="/" onClick={onLeave} className="flex min-h-11 min-w-[4.5rem] items-center gap-2.5 rounded-md">
        <BrandMark className="size-7 shrink-0 max-sm:hidden" />
        <span className="truncate font-display text-xl font-semibold leading-none tracking-tight sm:text-2xl">
          {roomId}
        </span>
      </Link>
      <span
        className={
          "flex shrink-0 items-center gap-2 rounded-full px-2.5 py-1 font-display text-sm font-semibold uppercase tracking-[0.14em] " +
          (live ? "bg-amber/12 text-amber" : status === "closed" ? "bg-danger/12 text-danger" : "bg-white/8 text-soft")
        }
      >
        <span
          aria-hidden="true"
          className={`size-2 rounded-full ${live ? "live-dot bg-amber" : status === "closed" ? "bg-danger" : "bg-soft"}`}
        />
        {status === "connecting" && reconnecting ? "Reconnecting" : STATUS_TEXT[status]}
      </span>
      {live ? (
        <span
          title="Audio is never stored"
          className="hidden shrink-0 text-sm font-medium text-muted sm:inline"
        >
          Live captions &middot; not recorded
        </span>
      ) : null}
      {demo ? (
        <span className="shrink-0 rounded-md border border-white/15 px-1.5 py-0.5 font-display text-sm font-semibold uppercase tracking-[0.14em] text-muted max-sm:hidden">
          demo
        </span>
      ) : null}
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {/* Offline on a phone: the clock and head count mean nothing, and the room name needs the space. */}
        <div className={live ? undefined : "max-sm:hidden"}>
          <LiveStatusPill
            participantCount={people}
            isSpeaking={Boolean(isSpeaking)}
            active={live}
            startedAt={startedAt}
          />
        </div>
        {onPeople ? (
          <button
            type="button"
            onClick={onPeople}
            aria-expanded={Boolean(peopleOpen)}
            aria-label={`${people} ${people === 1 ? "person" : "people"} in the room. Show people`}
            title="People (P)"
            {...{ [PEOPLE_OPENER]: "" }}
            className={`${live ? "" : "max-sm:hidden "}flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-2.5 text-base font-bold tabular-nums text-soft transition-colors hover:bg-white/10 hover:text-fg aria-expanded:bg-white/12 aria-expanded:text-fg`}
          >
            <PeopleIcon />
            {people}
          </button>
        ) : (
          <span
            aria-label={`${people} ${people === 1 ? "person" : "people"} in the room`}
            className={`${live ? "" : "max-sm:hidden "}flex min-h-11 items-center gap-1.5 rounded-full px-2.5 text-base font-bold tabular-nums text-soft`}
          >
            <PeopleIcon />
            {people}
          </span>
        )}
        {voices ? (
          <button
            type="button"
            onClick={voices.toggle}
            aria-pressed={!voices.hear}
            aria-label={voices.hear ? "Mute other people's voices" : "Hear other people's voices"}
            title={voices.hear ? "Hear voices: on (tap to mute the other speakers)" : "Hear voices: off"}
            className="glass flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-3 text-sm font-bold text-fg transition-colors hover:bg-white/12 aria-pressed:text-muted"
          >
            <VoicesIcon muted={!voices.hear} className="size-5" />
            <span className="max-lg:sr-only">Hear voices</span>
          </button>
        ) : null}
        {readAloud ? (
          <button
            type="button"
            onClick={readAloud.toggle}
            aria-pressed={readAloud.muted}
            aria-label={readAloud.muted ? "Turn read-aloud on" : "Turn read-aloud off"}
            title={readAloud.muted ? "Turn read-aloud on (hear translations)" : "Turn read-aloud off"}
            className="glass flex size-11 items-center justify-center rounded-full text-fg transition-colors hover:bg-white/12 aria-pressed:text-muted"
          >
            <SpeakerIcon muted={readAloud.muted} className="size-5" />
          </button>
        ) : null}
        <button
          type="button"
          onClick={onInvite}
          aria-label={inviteCopied ? "Invite link copied" : "Copy invite link"}
          className={
            "glass flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full px-3.5 text-base font-bold transition-colors sm:px-4 " +
            (inviteCopied ? "text-amber" : "text-fg hover:bg-white/12")
          }
        >
          {inviteCopied ? <CheckIcon /> : <LinkIcon />}
          <span className="max-sm:sr-only">{inviteCopied ? "Copied" : "Invite"}</span>
        </button>
      </div>
    </header>
  );
}

/** What the stage says before anyone has spoken. */
function EmptyStage({
  alone,
  onInvite,
  copied,
  status,
  reconnecting = false,
}: {
  reconnecting?: boolean;
  alone: boolean;
  onInvite: () => void;
  copied: boolean;
  status: RoomApi["status"];
}) {
  if (status !== "open") {
    // Offline or still connecting: say so, instead of the friendly "you are alone" prompt.
    const connecting = status === "connecting";
    return (
      <div role="status" className="flex max-w-2xl flex-col items-center gap-5 text-center">
        <div aria-hidden="true" className="flex w-52 flex-col items-center gap-2.5">
          <span className="h-2 w-2/3 rounded-full bg-white/10" />
          <span className="h-2 w-5/6 rounded-full bg-white/10" />
          <span className="h-3 w-1/2 rounded-full bg-danger/50" />
        </div>
        <h1 className="text-[2.25rem] font-bold leading-[1.08] tracking-[-0.02em] text-fg sm:text-6xl">
          {connecting ? (reconnecting ? "Reconnecting\u2026" : "Connecting\u2026") : "You are offline"}
        </h1>
        <p className="max-w-md text-lg leading-snug text-soft sm:text-xl">
          {connecting
            ? reconnecting
              ? "The connection dropped. Trying to get back in; captions resume on their own."
              : "Joining the room. Captions start in a moment."
            : "Captions and translation are paused until the connection is back. Press Reconnect below."}
        </p>
      </div>
    );
  }
  return (
    <div className="flex max-w-2xl flex-col items-center gap-5 text-center">
      <div aria-hidden="true" className="flex w-52 flex-col items-center gap-2.5">
        <span className="h-2 w-2/3 rounded-full bg-white/10" />
        <span className="h-2 w-5/6 rounded-full bg-white/10" />
        <span className="live-dot h-3 w-1/2 rounded-full bg-amber/70" />
      </div>
      <h1 className="text-[2.25rem] font-bold leading-[1.08] tracking-[-0.02em] text-fg sm:text-6xl">
        Say something.
      </h1>
      <p className="max-w-md text-lg leading-snug text-soft sm:text-xl">
        {alone
          ? "You are the only one here. Invite someone, then speak: everyone reads you in their own language."
          : "Tap the mic and speak. Everyone reads you in their own language, as you talk."}
      </p>
      {alone ? (
        <button
          type="button"
          onClick={onInvite}
          className="glass flex min-h-12 items-center gap-2.5 rounded-full px-6 text-base font-bold text-fg transition-colors hover:bg-white/12"
        >
          {copied ? <CheckIcon /> : <LinkIcon />}
          {copied ? "Invite link copied" : "Copy invite link"}
        </button>
      ) : null}
    </div>
  );
}

function CinemaRoom({
  roomId,
  room,
  selfId,
  demo,
  language,
  readAloud,
  startCamera = false,
  startMic = false,
  speakingOverride,
}: {
  roomId: string;
  room: RoomApi;
  selfId?: string | null;
  demo?: boolean;
  language: string;
  readAloud: ReadAloud;
  startCamera?: boolean;
  startMic?: boolean;
  speakingOverride?: ReadonlySet<string>;
}) {
  const router = useRouter();
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  // Drawer below 1024 px; from there up the assistant is a corner card, collapsible to a pill.
  const [drawerOpen, setDrawerOpen] = useState(false);
  const cardLayout = useCardLayout();
  const [minimised, setMinimised] = useAssistantMinimised();
  // Timestamp of the notes the reader last saw, for the "new notes" dot (T-41).
  const [notesSeenTs, setNotesSeenTs] = useState(0);
  const [endOpen, setEndOpen] = useState(false);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [showOriginal, setShowOriginal] = useState(true);
  const [captionSize, chooseCaptionSize] = useCaptionSize();
  const [zenMode, setZenMode] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [peopleOpen, setPeopleOpenState] = useState(false);
  // Text chat (T-60). It shares the right-hand place with the people panel: one at a time.
  const [chatOpen, setChatOpenState] = useState(false);
  // Newest chat message the reader has seen (its ts); later ones from others count as unread.
  const [chatSeenTs, setChatSeenTs] = useState(0);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function onRecorded(audio: RecordedAudio): Promise<void> {
    const b64 = await blobToBase64(audio.blob);
    room.sendUtterance(b64, audio.mimeType, audio.durationMs, audio.utteranceId);
  }
  async function onPartial(audio: RecordedAudio): Promise<void> {
    if (!audio.utteranceId) return;
    const b64 = await blobToBase64(audio.blob);
    room.sendPartial(b64, audio.mimeType, audio.durationMs, audio.utteranceId);
  }
  const open = room.status === "open";
  const mic = useHandsFreeMic(onRecorded, !open, { onPartial });
  const speaking = useSpeakingIds({
    selfId,
    selfSpeaking: mic.speaking,
    participants: room.participants,
    lines: room.lines,
    speakers: room.speakers,
    override: speakingOverride,
  });

  // Everyone's mic state for the badges: others as they reported it, yours from your own mic.
  const selfMic = mic.phase === "listening";
  const mics = useMemo(() => (selfId ? { ...room.mics, [selfId]: selfMic } : room.mics), [room.mics, selfId, selfMic]);
  const { setMic } = room;
  useEffect(() => {
    if (open && selfId) setMic(selfMic); // again after a reconnect: the new join starts unknown
  }, [open, selfId, selfMic, setMic]);

  // Camera tiles (T-50): the provider picks the real engine (T-49) or the dev-only fake.
  const camera = useRoomCamera({
    selfId: selfId ?? null,
    status: room.status,
    participants: room.participants,
    ended: room.ended,
    camera: room.camera,
  });
  // Live voice (remote speakers hear each other): the mic stream is the one the captions use.
  const [hearVoices, setHearVoices] = useState(true);
  const voice = useVoiceMesh({
    selfId: selfId ?? null,
    participants: room.participants,
    ended: room.ended,
    camera: room.camera,
    micStream: mic.stream,
    enabled: !demo,
  });
  const tilePeople = useRoomCameraPeople(room.participants, selfId ?? null);
  // The people panel (T-59): join times are what this browser saw, the server sends none.
  const [joinTimes, setJoinTimes] = useState<ReadonlyMap<string, number | null>>(() => new Map());
  const participantIds = room.participants.map((p) => p.participant_id).join(" ");
  useEffect(() => {
    if (!selfId || participantIds === "") return;
    const ids = participantIds.split(" ");
    const timer = window.setTimeout(() => setJoinTimes((prev) => nextJoinTimes(prev, ids, selfId, Date.now())), 0);
    return () => window.clearTimeout(timer);
  }, [participantIds, selfId]);
  const people = useMemo(
    () =>
      peopleRows({
        participants: room.participants,
        selfId,
        speakingIds: speaking,
        camerasOn: camera.camerasOn,
        mics,
        joinTimes,
      }),
    [room.participants, selfId, speaking, camera.camerasOn, mics, joinTimes],
  );
  const newestChatTs = room.chat.at(-1)?.ts ?? 0;
  const setChatOpen = useCallback(
    (open: boolean) => {
      setChatOpenState(open);
      if (open) setPeopleOpenState(false);
      setChatSeenTs(newestChatTs); // opening or closing: everything so far is read
    },
    [newestChatTs],
  );
  const setPeopleOpen = useCallback((open: boolean) => {
    setPeopleOpenState(open);
    if (open) setChatOpenState(false);
  }, []);
  const chatUnread = chatOpen
    ? 0
    : room.chat.filter((m) => m.ts > chatSeenTs && m.participant_id !== selfId).length;
  const closePeople = useCallback(() => setPeopleOpen(false), [setPeopleOpen]);
  const closeChat = useCallback(() => setChatOpen(false), [setChatOpen]);
  const tiles = useMemo(
    () => buildTiles({ participants: tilePeople, selfId, camera, speakingIds: speaking, mics }),
    [tilePeople, selfId, camera, speaking, mics],
  );
  const showTiles = camera.camerasOn.length > 0;
  const cameraModel = cameraButtonModel(camera.status, camera.error, camera.supported, camera.roomFull);
  // The note opens by itself when the camera ends in a problem and closes once it is on or off.
  const [cameraNoteOpen, setCameraNoteOpen] = useState(false);
  const [seenCameraStatus, setSeenCameraStatus] = useState<CameraStatus>(camera.status);
  if (seenCameraStatus !== camera.status) {
    setSeenCameraStatus(camera.status);
    if (CAMERA_PROBLEMS.includes(camera.status)) setCameraNoteOpen(true);
    else if (camera.status === "on" || camera.status === "off") setCameraNoteOpen(false);
  }
  const cameraNoteShown = cameraNoteOpen && cameraModel.note !== null;
  const { toggle: toggleCamera, retry: retryCamera } = camera;
  const pressCamera = useCallback(() => {
    if (cameraModel.problem) {
      setCameraNoteOpen(true);
      if (cameraModel.action === "retry") void retryCamera();
      return;
    }
    void toggleCamera();
  }, [cameraModel.problem, cameraModel.action, retryCamera, toggleCamera]);

  // The ready page's choice (T-57), applied once, the first time the room is joined: the same
  // start paths as the dock buttons, so nothing about the camera or the mic is duplicated here.
  const appliedLobbyChoice = useRef(false);
  const { toggle: toggleMic, phase: micPhase } = mic;
  const { start: startCameraNow, status: cameraStatus } = camera;
  useEffect(() => {
    if (appliedLobbyChoice.current || !open || !selfId) return;
    appliedLobbyChoice.current = true;
    if (startMic && micPhase === "off") toggleMic();
    if (startCamera && cameraStatus === "off") void startCameraNow();
  }, [open, selfId, startMic, startCamera, micPhase, cameraStatus, toggleMic, startCameraNow]);

  // Tell the room when your mic hears you (T-42). Only real changes are sent.
  const sentSpeaking = useRef(false);
  const { setSpeaking } = room;
  useEffect(() => {
    if (mic.speaking === sentSpeaking.current) return;
    sentSpeaking.current = mic.speaking;
    setSpeaking(mic.speaking);
  }, [mic.speaking, setSpeaking]);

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
    },
    [],
  );

  async function onCopyInvite() {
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

  function leaveRoom() {
    room.leave();
    router.push("/");
  }

  const notesTs = room.assistant.notes?.ts ?? 0;
  const toggleAssistant = useCallback(() => {
    // Opening or closing counts as having seen the notes that are there now.
    setNotesSeenTs(notesTs);
    if (cardLayout) setMinimised(!minimised);
    else setDrawerOpen((o) => !o);
  }, [notesTs, cardLayout, minimised, setMinimised]);
  const assistantMode: AssistantMode = cardLayout
    ? zenMode
      ? "hidden"
      : minimised
        ? "pill"
        : "card"
    : drawerOpen
      ? "drawer"
      : "hidden";
  const assistantOpen = assistantMode === "drawer";

  // Room shortcuts. Letter keys stay out of fields, buttons and open dialogs; Escape closes
  // only the topmost layer per press (capture phase, so the panels' own Escape handlers stay quiet).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        const layer = topmostLayer({
          end: endOpen,
          shortcuts: shortcutsOpen,
          people: peopleOpen,
          chat: chatOpen,
          assistant: assistantOpen,
          transcript: transcriptOpen,
          cameraNote: cameraNoteShown,
        });
        if (!layer) return;
        e.preventDefault();
        e.stopPropagation();
        if (layer === "end") setEndOpen(false);
        else if (layer === "shortcuts") setShortcutsOpen(false);
        else if (layer === "people") setPeopleOpen(false);
        else if (layer === "chat") setChatOpen(false);
        else if (layer === "assistant") toggleAssistant();
        else if (layer === "transcript") setTranscriptOpen(false);
        else setCameraNoteOpen(false);
        return;
      }
      const action = resolveShortcut({
        key: e.key,
        metaKey: e.metaKey,
        ctrlKey: e.ctrlKey,
        altKey: e.altKey,
        interactive: isInteractiveTarget(e.target),
        // The phone sheet is modal; the desktop drawer leaves the other shortcuts working.
        modalOpen: endOpen || shortcutsOpen || ((peopleOpen || chatOpen) && !cardLayout),
      });
      if (!action) return;
      e.preventDefault();
      if (action === "shortcuts") setShortcutsOpen(true);
      else if (action === "zen") setZenMode((v) => !v);
      else if (action === "transcript") setTranscriptOpen((v) => !v);
      else if (action === "assistant") toggleAssistant();
      else if (action === "camera") pressCamera();
      else if (action === "people") setPeopleOpen(!peopleOpen);
      else if (action === "chat") setChatOpen(!chatOpen);
      else setShowOriginal((v) => !v);
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [
    endOpen,
    shortcutsOpen,
    peopleOpen,
    setPeopleOpen,
    chatOpen,
    setChatOpen,
    cardLayout,
    assistantOpen,
    transcriptOpen,
    toggleAssistant,
    cameraNoteShown,
    pressCamera,
  ]);

  const presenceToasts = usePresenceToasts(room, selfId);
  const lastLine = room.lines.at(-1);
  const glowTint = lastLine ? speakerTint(lastLine.speakerName, lastLine.own) : "amber";
  const transcriptUrl = buildTranscriptUrl(BACKEND_HTTP_URL, roomId, language);

  return (
    <div
      className="cinema"
      data-hero={!zenMode && showTiles ? "true" : undefined}
      data-card={assistantMode === "card" ? "open" : "closed"}
      data-people={peopleOpen && cardLayout ? "open" : undefined}
      data-chat={chatOpen && cardLayout ? "open" : undefined}
      style={{ "--glow": TINT_VAR[glowTint] } as CSSProperties}
    >
      {!zenMode ? (
        <TopLine
          roomId={roomId}
          demo={demo}
          status={room.status}
          reconnecting={room.reconnecting}
          people={room.participants.length}
          inviteCopied={inviteCopied}
          onInvite={onCopyInvite}
          onLeave={room.leave}
          readAloud={demo ? undefined : { muted: readAloud.muted, toggle: readAloud.toggleMute }}
          voices={demo ? undefined : { hear: hearVoices, toggle: () => setHearVoices((on) => !on) }}
          isSpeaking={speaking.size > 0}
          startedAt={room.startedAt}
          peopleOpen={peopleOpen}
          onPeople={() => setPeopleOpen(!peopleOpen)}
        />
      ) : (
        <button
          type="button"
          onClick={() => setZenMode(false)}
          aria-label="Exit focus mode"
          title="Exit focus mode (Z)"
          className="glass absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] z-10 flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold text-soft transition-colors hover:bg-white/12 hover:text-fg sm:right-6 sm:top-4"
        >
          <span aria-hidden="true" className="live-dot size-2 rounded-full bg-amber" />
          Focus mode
          {camera.status === "on" ? (
            <>
              <span aria-hidden="true" className="text-muted">
                &middot;
              </span>
              <span className="zen-cam">Camera on</span>
            </>
          ) : null}
          <span aria-hidden="true" className="text-muted">
            &middot;
          </span>
          <span>Exit</span>
          <kbd aria-hidden="true" className="rounded border border-white/20 px-1.5 py-px font-sans text-[0.75rem] max-sm:hidden">
            Z
          </kbd>
        </button>
      )}

      <VoiceAudio streams={voice.remoteStreams} hear={hearVoices} ducked={readAloud.dubbing !== null} />

      {!zenMode && showTiles ? <VideoGrid tiles={tiles} onReconnect={camera.reconnectPeer} /> : null}

      {!zenMode && !showTiles ? (
        <section aria-label="People" className="relative z-10 px-3 pb-2 pt-1 sm:pt-3">
          <PeopleRow
            participants={room.participants}
            selfId={selfId}
            speakingIds={speaking}
            subscribeLevel={mic.subscribeLevel}
            mics={mics}
          />
        </section>
      ) : null}

      {/* While reconnecting the status pill sits above the dock: keep the last caption clear of it. */}
      <main className={"relative flex min-h-0 flex-1 flex-col" + (room.status === "connecting" ? " pb-14" : "")}>
        <CaptionStage
          lines={room.lines}
          partials={room.partials}
          size={captionSize}
          marks={marks}
          showOriginal={showOriginal}
          dubbing={readAloud.dubbing}
        >
          <EmptyStage
            status={room.status}
            reconnecting={room.reconnecting}
            alone={room.participants.length <= 1}
            onInvite={onCopyInvite}
            copied={inviteCopied}
          />
        </CaptionStage>
      </main>

      {!zenMode ? <PresenceToasts toasts={presenceToasts} /> : null}

      {/* With the transcript open on a wide screen the dock recentres in the space left of the drawer;
          on narrower screens the drawer covers it, so the dock is hidden instead of half visible. */}
      <div
        data-transcript={transcriptOpen ? "open" : "closed"}
        className={
          "dock-zone absolute bottom-0 left-0 z-20 flex flex-col items-center gap-2.5 px-3 pb-[max(1rem,env(safe-area-inset-bottom))] transition-[right] duration-300 sm:pb-6 " +
          (transcriptOpen ? "right-0 max-lg:invisible lg:right-[30rem]" : "right-0")
        }
      >
        <div className="flex w-full max-w-xl flex-col gap-2">
          <ErrorBanner
            error={room.error}
            status={room.status}
            reconnecting={room.reconnecting}
            onDismiss={room.clearError}
            onReconnect={room.reconnect}
          />
          {readAloud.unavailable ? (
            <p
              role="status"
              className="glass rounded-lg border-l-4 border-l-amber px-4 py-2 text-base text-fg"
            >
              Read aloud unavailable
            </p>
          ) : null}
          {cameraNoteShown ? (
            <CameraNote
              model={cameraModel}
              onAction={() => void retryCamera()}
              onClose={() => setCameraNoteOpen(false)}
            />
          ) : null}
        </div>
        <ControlDock
          mic={<MicControl mic={mic} disabled={!open} />}
          camera={<CameraButton model={cameraModel} onPress={pressCamera} />}
          captionSize={captionSize}
          onCaptionSize={chooseCaptionSize}
          transcriptOpen={transcriptOpen}
          onTranscript={() => setTranscriptOpen((o) => !o)}
          linesCount={room.lines.length}
          assistantOpen={assistantMode === "drawer" || assistantMode === "card"}
          onAssistant={toggleAssistant}
          assistantFresh={hasFreshNotes(room.assistant.notes, notesSeenTs)}
          chatOpen={chatOpen}
          onChat={() => setChatOpen(!chatOpen)}
          chatUnread={chatUnread}
          showOriginal={showOriginal}
          onShowOriginal={() => setShowOriginal((v) => !v)}
          zenMode={zenMode}
          onZenMode={() => setZenMode((v) => !v)}
          onShortcuts={() => setShortcutsOpen(true)}
          onEnd={() => setEndOpen(true)}
          endDisabled={!open || roomId === DEMO_ROOM_ID}
        />
        <MicStatus mic={mic} disabled={!open} />
      </div>

      {transcriptOpen ? (
        <TranscriptDrawer
          lines={room.lines}
          marks={marks}
          dubbing={readAloud.dubbing}
          highlights={highlights}
          selfName={selfName}
          transcriptUrl={transcriptUrl}
          onClose={() => setTranscriptOpen(false)}
        />
      ) : null}
      <AssistantPanel
        assistant={room.assistant}
        selfName={selfName}
        canAsk={open && room.assistant.available === true}
        onAsk={room.ask}
        onClose={toggleAssistant}
        mode={assistantMode}
        fresh={hasFreshNotes(room.assistant.notes, notesSeenTs)}
        onExpand={toggleAssistant}
      />
      {peopleOpen ? <PeoplePanel rows={people} wide={cardLayout} onClose={closePeople} /> : null}
      {chatOpen ? (
        <ChatPanel
          messages={room.chat}
          selfId={selfId ?? null}
          wide={cardLayout}
          canSend={open && !room.ended}
          limited={room.chatLimited}
          onSend={room.sendChat}
          onClose={closeChat}
        />
      ) : null}
      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      {endOpen ? (
        <EndDialog
          onLeave={leaveRoom}
          onEndAll={() => {
            setEndOpen(false);
            room.endMeeting();
          }}
          onCancel={() => setEndOpen(false)}
        />
      ) : null}
    </div>
  );
}
