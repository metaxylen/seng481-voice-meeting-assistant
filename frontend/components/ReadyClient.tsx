"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { ReadyScreen } from "@/components/ReadyScreen";
import { parseJoinInfo, readJoinInfoRaw } from "@/lib/session";

const noopSubscribe = () => () => {};
// null on the server: sessionStorage exists only in the browser.
const serverSnapshot = () => null;

/** The step between the join form and the room: needs what the form saved, else back to the form. */
export function ReadyClient() {
  const router = useRouter();
  const params = useParams<{ roomId: string }>();
  const roomId = decodeURIComponent(params.roomId);

  const raw = useSyncExternalStore(noopSubscribe, readJoinInfoRaw, serverSnapshot);
  const info = useMemo(() => (raw === null ? null : parseJoinInfo(raw)), [raw]);
  const missing = raw !== null && (info === null || info.roomId !== roomId);

  useEffect(() => {
    if (missing) router.replace(`/?room=${encodeURIComponent(roomId)}`);
  }, [missing, roomId, router]);

  if (raw === null || missing || info === null) {
    return (
      <main className="flex flex-1 items-center justify-center">
        <p className="text-muted">Getting ready&hellip;</p>
      </main>
    );
  }
  return <ReadyScreen info={info} onJoin={() => router.push("/room/" + encodeURIComponent(roomId))} />;
}
