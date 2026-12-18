"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { RoomScreen } from "@/components/RoomScreen";
import { DEMO_ENABLED } from "@/lib/config";
import { DEMO_SELF_ID } from "@/lib/demo";
import { isJoinErrorCode, JOIN_ERROR_KEY } from "@/lib/errorMessages";
import { parseJoinInfo, readJoinInfoRaw, withDemoReadAloud, type JoinInfo } from "@/lib/session";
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

function LiveRoom({ roomId, info: joined }: { roomId: string; info: JoinInfo }) {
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
    try {
      sessionStorage.setItem(JOIN_ERROR_KEY, joinError);
    } catch {
      // Storage blocked: the join form opens without the message, still better than a dead room.
    }
    router.replace("/");
  }, [joinError, router]);

  if (joinError) return <Loading />;
  return (
    <RoomScreen
      roomId={roomId}
      room={room}
      selfId={room.selfId}
      language={info.language}
      tts={info.tts}
    />
  );
}

function DemoRoom({ roomId }: { roomId: string }) {
  const room = useDemoRoom();
  return <RoomScreen roomId={roomId} room={room} selfId={room.selfId ?? DEMO_SELF_ID} demo language="en" />;
}

export function RoomClient() {
  const router = useRouter();
  const params = useParams<{ roomId: string }>();
  const roomId = decodeURIComponent(params.roomId);
  const searchParams = useSearchParams();
  const demo = DEMO_ENABLED && searchParams.get("demo") === "1";

  const raw = useSyncExternalStore(noopSubscribe, readJoinInfoRaw, serverSnapshot);
  const info = useMemo(() => (raw === null ? null : parseJoinInfo(raw)), [raw]);
  const mismatch = raw !== null && !demo && (info === null || info.roomId !== roomId);

  useEffect(() => {
    if (mismatch) router.replace("/");
  }, [mismatch, router]);

  if (demo) return <DemoRoom roomId={roomId} />;
  if (raw === null || mismatch || info === null) return <Loading />;
  return <LiveRoom roomId={roomId} info={info} />;
}
