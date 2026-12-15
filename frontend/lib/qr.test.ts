import { describe, expect, it } from "vitest";
import { makeQrPath, pathToGrid } from "@/lib/qr";

describe("makeQrPath", () => {
  const url = "https://abc-def.trycloudflare.com/listen/hall-1";
  const qr = makeQrPath(url);
  const grid = pathToGrid(qr);

  it("makes a square symbol with a quiet zone", () => {
    expect(qr.size).toBeGreaterThanOrEqual(21);
    expect(qr.size % 4).toBe(1); // 21, 25, 29 ... modules per side
    expect(qr.viewSize).toBe(qr.size + 4);
    expect(grid).toHaveLength(qr.size);
  });

  it("has the three finder patterns", () => {
    const finder = (row: number, col: number) => {
      // 7x7: dark ring, light ring, 3x3 dark centre
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 7; c++) {
          const ring = Math.max(Math.abs(r - 3), Math.abs(c - 3));
          const dark = ring !== 2;
          if (grid[row + r][col + c] !== dark) return false;
        }
      }
      return true;
    };
    expect(finder(0, 0)).toBe(true);
    expect(finder(0, qr.size - 7)).toBe(true);
    expect(finder(qr.size - 7, 0)).toBe(true);
  });

  it("is deterministic and depends on the text", () => {
    expect(makeQrPath(url).d).toBe(qr.d);
    expect(makeQrPath(url + "x").d).not.toBe(qr.d);
  });

  it("handles non-ASCII room names", () => {
    expect(() => makeQrPath("http://localhost:3000/listen/s%C4%B1n%C4%B1f")).not.toThrow();
  });
});
