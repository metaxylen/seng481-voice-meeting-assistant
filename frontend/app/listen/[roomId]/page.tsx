import { Suspense } from "react";
import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import { PageLoading } from "@/components/PageLoading";
import { ListenScreen } from "@/components/ListenScreen";
import "@/app/stage.css";

// Same single family as the home screen. latin-ext is required for Turkish letters.
const geist = Geist({
  variable: "--font-geist",
  subsets: ["latin", "latin-ext"],
  display: "swap",
});

export const metadata: Metadata = { title: "Read along · Meeting Translate" };
// Phones: no zoom-on-focus surprises, and the keyboard must not resize the caption list oddly.
export const viewport: Viewport = { themeColor: "#161718", colorScheme: "dark", viewportFit: "cover" };

// The route param is request data: read it inside Suspense so the page shell can be prerendered.
async function ListenRoom({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  return <ListenScreen roomId={decodeURIComponent(roomId)} />;
}

export default function ListenPage({ params }: { params: Promise<{ roomId: string }> }) {
  return (
    <div className={`${geist.className} contents`}>
      <Suspense fallback={<PageLoading label="Opening the captions…" />}>
        <ListenRoom params={params} />
      </Suspense>
    </div>
  );
}
