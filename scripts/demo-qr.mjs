// Prints a URL as an ASCII QR code (uses the frontend's qrcode-generator, so no qrencode needed).
// Usage: node scripts/demo-qr.mjs <url>
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const url = process.argv[2];
if (!url) process.exit(1);
const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, "..", "frontend", "package.json"));
const qrcode = require("qrcode-generator");

const qr = qrcode(0, "M");
qr.addData(url);
qr.make();
const n = qr.getModuleCount();
const quiet = 2;
const dark = (r, c) => r >= 0 && c >= 0 && r < n && c < n && qr.isDark(r, c);
// Two module rows per text line with half blocks; dark modules print as spaces on a white block
// background, so the code also scans on a dark terminal.
const lines = [];
for (let r = -quiet; r < n + quiet; r += 2) {
  let line = "";
  for (let c = -quiet; c < n + quiet; c++) {
    const top = dark(r, c);
    const bottom = dark(r + 1, c);
    line += top && bottom ? " " : top ? "\u2584" : bottom ? "\u2580" : "\u2588";
  }
  lines.push(line);
}
console.log(lines.join("\n"));
