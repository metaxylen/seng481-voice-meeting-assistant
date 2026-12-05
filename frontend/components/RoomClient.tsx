"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { RoomScreen } from "@/components/RoomScreen";
import { DEMO_ENABLED } from "@/lib/config";
import { DEMO_SELF_ID } from "@/lib/demo";
import { parseJoinInfo, readJoinInfoRaw, type JoinInfo } from "@/lib/session";
import { useDemoRoom } from "@/lib/useDemoRoom";
import { useRoomSocket } from "@/lib/useRoomSocket";

const noopSubscribe = () => () => {};
// null on the server: sessionStorage exists only in the browser.
const serverSnapshot = () => null;

function Loading() {
  return (
    <main className="flex flex-1 items-center justify-center">
      <p className="text-fog-dim">Joining room&hellip;</p>
    </main>
  );
}

function LiveRoom({ roomId, info }: { roomId: string; info: JoinInfo }) {
  const room = useRoomSocket(info);
  // Names are unique per room (name_taken), so the name finds our own participant entry.
  const selfId = room.participants.find((p) => p.name === info.name)?.participant_id;
  return <RoomScreen roomId={roomId} room={room} selfId={selfId} />;
}

function DemoRoom({ roomId }: { roomId: string }) {
  const room = useDemoRoom();
  return <RoomScreen roomId={roomId} room={room} selfId={DEMO_SELF_ID} demo />;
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
