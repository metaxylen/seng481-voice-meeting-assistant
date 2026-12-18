"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { guestName, nextRoomId, parseDirectParams, pickLanguage } from "@/lib/directJoin";
import { RoomScreen } from "@/components/RoomScreen";
import { DEMO_ENABLED } from "@/lib/config";
import { DEMO_SELF_ID } from "@/lib/demo";
import { isJoinErrorCode, JOIN_ERROR_KEY } from "@/lib/errorMessages";
import { parseJoinInfo, readJoinInfoRaw, saveJoinInfo, withDemoReadAloud, type JoinInfo } from "@/lib/session";
import { useDemoRoom } from "@/lib/useDemoRoom";
import { useRoomSocket } from "@/lib/useRoomSocket";

const noopSubscribe = () => () => {};
// null on the server: sessionStorage exists only in the browser.
const serverSnapshot = () => null;

function Loading() {
  return (
    <main className="flex flex-1 items-center justify-center">
      <p className="text-muted">Joining room&hellip;</p>
    </main>
  );
}

function LiveRoom({
  roomId,
  info: joined,
  direct,
  onDirectRetry,
}: {
  roomId: string;
  info: JoinInfo;
  direct: boolean;
  onDirectRetry: () => void;
}) {
  // The demo room is all about hearing the dubbed voices: read-aloud starts on there.
  const info = useMemo(() => withDemoReadAloud(joined), [joined]);
  const room = useRoomSocket(info);
  const router = useRouter();
  // A join that the server refused (name taken, room full, ...) belongs under the join form.
  // Once `joined` arrived (selfId set) the same codes mean something else and stay here.
  const joinError =
    room.selfId === null && room.error && isJoinErrorCode(room.error.code)
      ? room.error.code
      : null;

  useEffect(() => {
    if (!joinError) return;
    if (direct && joinError === "name_taken") {
      onDirectRetry(); // a new guest suffix, same room
      return;
    }
    if (direct && joinError === "meeting_ended") {
      router.replace(`/room/${encodeURIComponent(nextRoomId(roomId))}`); // a fresh room, never a dead end
      return;
    }
    try {
      sessionStorage.setItem(JOIN_ERROR_KEY, joinError);
    } catch {
      // Storage blocked: the join form opens without the message, still better than a dead room.
    }
    router.replace("/");
  }, [joinError, router, direct, onDirectRetry, roomId]);

  if (joinError) return <Loading />;
  return (
    <RoomScreen
      roomId={roomId}
      room={room}
      selfId={room.selfId}
      language={info.language}
      tts={info.tts}
      startCamera={info.camera === true}
      startMic={info.mic === true}
    />
  );
}

function DemoRoom({ roomId }: { roomId: string }) {
  const room = useDemoRoom();
  return <RoomScreen roomId={roomId} room={room} selfId={room.selfId ?? DEMO_SELF_ID} demo language="en" />;
}

export function RoomClient() {
  const params = useParams<{ roomId: string }>();
  const roomId = decodeURIComponent(params.roomId);
  const searchParams = useSearchParams();
  const demo = DEMO_ENABLED && searchParams.get("demo") === "1";

  const raw = useSyncExternalStore(noopSubscribe, readJoinInfoRaw, serverSnapshot);
  const stored = useMemo(() => (raw === null ? null : parseJoinInfo(raw)), [raw]);
  // Opening /room/<id> without joining first: join straight away as a guest (or as the saved
  // identity). ?name= and ?lang= override. The random seed only matters in the browser.
  const [attempt, setAttempt] = useState(0);
  const [seed] = useState(() => Math.random());
  const direct = useMemo(() => {
    if (raw === null || demo || (stored !== null && stored.roomId === roomId)) return null;
    const p = parseDirectParams(window.location.search);
    const rand = (seed + attempt * 0.6180339887) % 1;
    return {
      roomId,
      name: p.name ?? stored?.name ?? guestName(rand),
      language: p.lang ?? stored?.language ?? pickLanguage(navigator.languages ?? [navigator.language]),
      tts: stored?.tts ?? true,
      // No ready page on a direct link: the room starts as before, camera and mic off until tapped.
      camera: false,
      mic: false,
    } satisfies JoinInfo;
  }, [raw, demo, stored, roomId, seed, attempt]);
  const info = direct ?? stored;

  useEffect(() => {
    if (direct) saveJoinInfo(direct);
  }, [direct]);

  if (demo) return <DemoRoom roomId={roomId} />;
  if (raw === null || info === null) return <Loading />;
  return (
    <LiveRoom
      key={`${info.roomId}:${info.name}`}
      roomId={roomId}
      info={info}
      direct={direct !== null || attempt > 0}
      onDirectRetry={() => setAttempt((n) => n + 1)}
    />
  );
}
