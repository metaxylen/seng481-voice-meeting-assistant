"use client";

import type { CSSProperties } from "react";
import { VideoTile } from "@/components/cinema/VideoTile";
import { tileLayout, type Tile, type TileLayout } from "@/lib/cameraTiles";

/** Column start for the first tile of a centred last row (two grid sub-columns per tile). */
function placementFor(index: number, count: number, layout: TileLayout): string {
  if (!layout.lastRowCentered) return "auto";
  const lastRowFirst = (layout.rows - 1) * layout.columns;
  if (index !== lastRowFirst) return "auto";
  const inLastRow = count - lastRowFirst;
  return String(1 + layout.columns - inLastRow);
}

/**
 * Everyone in the room as video or avatar tiles, in the page flow between the top line and the
 * captions (never over them). Columns follow `tileLayout`; the width is capped so the grid stays
 * inside its height budget (camera.css).
 */
export function VideoGrid({ tiles, onReconnect }: { tiles: Tile[]; onReconnect: (participantId: string) => void }) {
  const count = tiles.length;
  const wide = tileLayout(count, false);
  const compact = tileLayout(count, true);
  const vars = {
    "--wc": wide.columns,
    "--wr": wide.rows,
    "--wsub": wide.columns * 2,
    "--cc": compact.columns,
    "--cr": compact.rows,
    "--csub": compact.columns * 2,
  } as CSSProperties;
  const speakers = tiles.filter((t) => t.speaking).map((t) => (t.self ? "You" : t.name));

  return (
    <div className="vgrid-wrap">
      <ul role="list" aria-label="Video tiles" className="vgrid" data-count={count} style={vars}>
        {tiles.map((tile, i) => (
          <VideoTile
            key={tile.id}
            tile={tile}
            placement={[placementFor(i, count, wide), placementFor(i, count, compact)]}
            onReconnect={onReconnect}
          />
        ))}
      </ul>
      <p role="status" className="sr-only">
        {speakers.length > 0 ? `${speakers.join(", ")} speaking` : ""}
      </p>
    </div>
  );
}
