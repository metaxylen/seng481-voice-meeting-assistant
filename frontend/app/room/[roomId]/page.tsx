import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import { RoomClient } from "@/components/RoomClient";

// Suspense is required: RoomClient reads route params and the query string in the browser.
export default function RoomPage() {
  return (
    <Suspense fallback={<PageLoading label="Joining room…" />}>
      <RoomClient />
    </Suspense>
  );
}
