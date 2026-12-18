// Writes deck.pdf (13 pages, 1920 x 1080) from the print layout of index.html with headless Chrome.
// Run: node docs/presentation/export-pdf.mjs   (Node 22, Google Chrome installed; CHROME overrides the path)
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));
const chromePath = process.env.CHROME || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
].find(existsSync);
if (!chromePath) { console.error('Chrome not found; set CHROME'); process.exit(1); }
const port = 9300 + Math.floor(Math.random() * 500);
const profile = mkdtempSync(join(tmpdir(), 'deck-pdf-'));
const chrome = spawn(chromePath, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--force-device-scale-factor=1'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  for (let i = 0; i < 300; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/json/version`)).ok) break; } catch { /* not up yet */ } await sleep(200); }
  const tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0; const pending = new Map();
  ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } });
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: pathToFileURL(join(dir, 'index.html')).href });
  await sleep(2500);
  // the deck's own beforeprint handler reveals every step and grows the charts; emulate print so the print CSS applies
  await send('Emulation.setEmulatedMedia', { media: 'print' });
  await send('Runtime.evaluate', { expression: "window.dispatchEvent(new Event('beforeprint'))" });
  await sleep(2500);
  const r = await send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true, paperWidth: 20, paperHeight: 11.25, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 });
  writeFileSync(join(dir, 'deck.pdf'), Buffer.from(r.result.data, 'base64'));
  console.log('wrote deck.pdf');
  ws.close();
} finally {
  chrome.kill();
}
process.exit(0);
