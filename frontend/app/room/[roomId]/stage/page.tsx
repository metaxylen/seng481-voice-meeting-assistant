import type { Metadata } from "next";
import { Geist } from "next/font/google";
import { StageScreen } from "@/components/StageScreen";
import "@/app/stage.css";

// The stage uses the home screen's single family. latin-ext is required for Turkish letters.
const geist = Geist({
  variable: "--font-geist",
  subsets: ["latin", "latin-ext"],
  display: "swap",
});

export const metadata: Metadata = { title: "Stage · Meeting Translate" };

export default async function StagePage({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  return (
    <div className={`${geist.className} contents`}>
      <StageScreen roomId={decodeURIComponent(roomId)} />
    </div>
  );
}
