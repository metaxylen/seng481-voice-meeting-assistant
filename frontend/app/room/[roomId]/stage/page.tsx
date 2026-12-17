import { Suspense } from "react";
import type { Metadata } from "next";
import { Geist } from "next/font/google";
import { PageLoading } from "@/components/PageLoading";
import { StageScreen } from "@/components/StageScreen";
import "@/app/stage.css";

// The stage uses the home screen's single family. latin-ext is required for Turkish letters.
const geist = Geist({
  variable: "--font-geist",
  subsets: ["latin", "latin-ext"],
  display: "swap",
});

export const metadata: Metadata = { title: "Stage · Meeting Translate" };

// The route param is request data: read it inside Suspense so the page shell can be prerendered.
async function StageRoom({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  return <StageScreen roomId={decodeURIComponent(roomId)} />;
}

export default function StagePage({ params }: { params: Promise<{ roomId: string }> }) {
  return (
    <div className={`${geist.className} contents`}>
      <Suspense fallback={<PageLoading label="Opening the stage…" />}>
        <StageRoom params={params} />
      </Suspense>
    </div>
  );
}
