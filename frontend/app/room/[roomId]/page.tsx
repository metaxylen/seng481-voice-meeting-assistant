import { Suspense } from "react";
import { RoomClient } from "@/components/RoomClient";

// Suspense is required: RoomClient reads route params and the query string in the browser.
export default function RoomPage() {
  return (
    <Suspense
      fallback={
        <main className="flex flex-1 items-center justify-center">
          <p className="text-fog-dim">Joining room&hellip;</p>
        </main>
      }
    >
      <RoomClient />
    </Suspense>
  );
}
