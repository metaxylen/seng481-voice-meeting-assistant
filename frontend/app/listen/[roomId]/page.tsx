import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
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

export default async function ListenPage({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  return (
    <div className={`${geist.className} contents`}>
      <ListenScreen roomId={decodeURIComponent(roomId)} />
    </div>
  );
}
