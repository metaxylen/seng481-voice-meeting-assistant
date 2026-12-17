"use client";

import { useMemo } from "react";
import { displayUrl } from "@/lib/invite";
import { makeQrPath } from "@/lib/qr";

/**
 * The room's QR code and, under it, the address as text (T-40). Made in the browser, no network
 * service. Pass the audience link from `buildListenUrl(origin, roomId)`.
 *
 * Plug-in point for the room screen (RoomScreen.tsx, owned by another task): render
 * `<JoinQr url={buildListenUrl(origin, roomId)} size={176} />` in the room's invite menu, where
 * `origin` comes from `useOrigin()`.
 */
export function JoinQr({
  url,
  size = 176,
  showUrl = true,
  className = "",
}: {
  url: string;
  /** Side of the white tile in CSS px. */
  size?: number;
  /** Show the address as text under the tile (the stage prints it beside the tile instead). */
  showUrl?: boolean;
  className?: string;
}) {
  const qr = useMemo(() => (url ? makeQrPath(url) : null), [url]);
  if (!qr) return null;
  return (
    <figure className={`join-qr ${className}`} style={{ width: size }}>
      <svg
        role="img"
        aria-label={`QR code that opens ${displayUrl(url)}`}
        viewBox={`0 0 ${qr.viewSize} ${qr.viewSize}`}
        width={size}
        height={size}
        shapeRendering="crispEdges"
        className="join-qr-tile"
      >
        <rect width={qr.viewSize} height={qr.viewSize} fill="#f7f3ea" />
        <path d={qr.d} fill="#0d0e16" />
      </svg>
      {showUrl ? <figcaption className="join-qr-url">{displayUrl(url)}</figcaption> : null}
    </figure>
  );
}
