import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import { ReadyClient } from "@/components/ReadyClient";
import "../../home.css";
import "../ready.css";


export const metadata = { title: "Get ready · Meeting Translate" };

export default function ReadyPage() {
  return (
    <div className={`home ready flex min-h-dvh flex-1 flex-col`}>
      <Suspense fallback={<PageLoading label="Getting ready…" />}>
        <ReadyClient />
      </Suspense>
    </div>
  );
}
