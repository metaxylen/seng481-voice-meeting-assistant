"use client";

import { useRef, type CSSProperties } from "react";
import { initials, speakerTint } from "@/components/SpeakerChip";
import { MicBadge, micBadgeState } from "@/components/cinema/MicBadge";
import { TINT_VAR } from "@/components/cinema/tint";
import type { Tile } from "@/lib/cameraTiles";
import { languageLabel } from "@/lib/languages";
import { useAttachStream } from "@/lib/useAttachStream";

const STATE_WORDS: Record<Tile["state"], string> = {
  live: "camera on",
  connecting: "camera connecting",
  reconnecting: "video reconnecting",
  failed: "video unavailable",
  off: "camera off",
};

/** The screen-reader name of a tile, for example "Serenay, camera on, speaking". */
export function tileName(tile: Tile): string {
  const who = tile.self ? `You (${tile.name})` : tile.name;
  const mic = micBadgeState(tile.mic, tile.speaking);
  return `${who}, ${STATE_WORDS[tile.state]}${mic ? `, ${mic === "off" ? "mic off" : mic}` : ""}`;
}

/** One person in the video grid: live video, or their avatar while the video is missing. */
export function VideoTile({
  tile,
  placement,
  onReconnect,
}: {
  tile: Tile;
  /** Grid column start for a centred last row: [wide, compact], "auto" otherwise. */
  placement: [string, string];
  onReconnect: (participantId: string) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  useAttachStream(video, tile.stream);
  const tint = speakerTint(tile.name, tile.self);
  const mic = micBadgeState(tile.mic, tile.speaking);
  const showVideo = tile.stream !== null && (tile.state === "live" || tile.state === "reconnecting");

  return (
    <li
      role="listitem"
      aria-label={tileName(tile)}
      className="vtile"
      data-speaking={tile.speaking}
      data-state={tile.state}
      data-self={tile.self}
      style={{ "--tint": TINT_VAR[tint], "--ws": placement[0], "--cs": placement[1] } as CSSProperties}
    >
      {showVideo ? (
        <video
          ref={video}
          autoPlay
          playsInline
          muted
          disablePictureInPicture
          aria-hidden="true"
          className="vtile-video"
          data-mirror={tile.self}
        />
      ) : (
        <span aria-hidden="true" className="vtile-avatar">
          <span className="vtile-initials">{initials(tile.name) || "?"}</span>
        </span>
      )}

      {tile.state === "connecting" ? (
        <span aria-hidden="true" className="vtile-status">
          <span className="vtile-spinner" />
          Connecting
        </span>
      ) : tile.state === "reconnecting" ? (
        <span aria-hidden="true" className="vtile-status">
          <span className="vtile-spinner" />
          Reconnecting
        </span>
      ) : tile.state === "failed" ? (
        <span className="vtile-status vtile-failed">
          <span aria-hidden="true">Video unavailable</span>
          <button type="button" onClick={() => onReconnect(tile.id)} className="vtile-retry">
            Reconnect<span className="sr-only"> {tile.name}</span>
          </button>
        </span>
      ) : null}

      <span aria-hidden="true" className="vtile-label">
        <span className="vtile-name">{tile.self ? "You" : tile.name}</span>
        <span className="vtile-lang" title={languageLabel(tile.language)}>
          {tile.language.toUpperCase()}
        </span>
        {mic ? (
          <span className="vtile-mic">
            <MicBadge state={mic} />
          </span>
        ) : null}
      </span>
    </li>
  );
}
