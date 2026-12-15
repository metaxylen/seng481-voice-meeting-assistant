// QR code for the stage (T-40), made in the browser with `qrcode-generator` (MIT, no
// dependencies). No network service: the room link never leaves the page.
import qrcode from "qrcode-generator";

export type QrPath = {
  /** Modules per side, without the quiet zone. */
  size: number;
  /** One SVG path (viewBox 0 0 size size) holding every dark module as a run per row. */
  d: string;
  /** Modules per side including the quiet zone. */
  viewSize: number;
  /** Offset of the symbol inside the quiet zone. */
  margin: number;
};

/** Error correction M survives a scuffed or glared projector image; the link is short anyway. */
export function makeQrPath(text: string, margin = 2): QrPath {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const size = qr.getModuleCount();
  let d = "";
  for (let row = 0; row < size; row++) {
    let col = 0;
    while (col < size) {
      if (!qr.isDark(row, col)) {
        col++;
        continue;
      }
      const start = col;
      while (col < size && qr.isDark(row, col)) col++;
      d += `M${start + margin} ${row + margin}h${col - start}v1h-${col - start}z`;
    }
  }
  return { size, d, viewSize: size + margin * 2, margin };
}

/** The dark modules back as a grid (used by the tests). */
export function pathToGrid(qr: QrPath): boolean[][] {
  const grid = Array.from({ length: qr.size }, () => Array<boolean>(qr.size).fill(false));
  for (const match of qr.d.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
    const x = Number(match[1]) - qr.margin;
    const y = Number(match[2]) - qr.margin;
    for (let i = 0; i < Number(match[3]); i++) grid[y][x + i] = true;
  }
  return grid;
}
