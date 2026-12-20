import { Geist } from "next/font/google";
import { Suspense } from "react";
import { ReadyClient } from "@/components/ReadyClient";
import "../../home.css";
import "../ready.css";

// Same single family as the home screen, so the join flow looks like one thing.
const geist = Geist({
  variable: "--font-geist",
  subsets: ["latin", "latin-ext"],
  display: "swap",
});

export const metadata = { title: "Get ready · Meeting Translate" };

export default function ReadyPage() {
  return (
    <div className={`home ready ${geist.className} flex min-h-dvh flex-1 flex-col`}>
      <Suspense
        fallback={
          <main className="flex flex-1 items-center justify-center">
            <p className="text-muted">Getting ready&hellip;</p>
          </main>
        }
      >
        <ReadyClient />
      </Suspense>
    </div>
  );
}
