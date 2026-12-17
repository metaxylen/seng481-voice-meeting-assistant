import { Suspense } from "react";
import type { Metadata } from "next";
import { PageLoading } from "@/components/PageLoading";
import { StageScreen } from "@/components/StageScreen";
import "@/app/stage.css";


export const metadata: Metadata = { title: "Stage · Meeting Translate" };

// The route param is request data: read it inside Suspense so the page shell can be prerendered.
async function StageRoom({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  return <StageScreen roomId={decodeURIComponent(roomId)} />;
}

export default function StagePage({ params }: { params: Promise<{ roomId: string }> }) {
  return (
    <div className={`contents`}>
      <Suspense fallback={<PageLoading label="Opening the stage…" />}>
        <StageRoom params={params} />
      </Suspense>
    </div>
  );
}
