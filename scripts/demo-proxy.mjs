// One public port for the whole app (demo day). Node core only, no dependencies.
//   /ws (WebSocket), /health, /rooms/...  ->  backend
//   everything else                        ->  `next start`
// Usage: node scripts/demo-proxy.mjs --port 3000 --next 3010 --backend 8000 [--host 0.0.0.0]
import http from "node:http";
import net from "node:net";
import { fileURLToPath } from "node:url";

/** True for the paths the backend serves. */
export function isBackendPath(url = "") {
  const path = url.split("?")[0];
  return path === "/ws" || path === "/health" || path.startsWith("/rooms/");
}

function parseArgs(argv) {
  const out = { host: "0.0.0.0" };
  for (let i = 0; i < argv.length; i += 2) out[argv[i].replace(/^--/, "")] = argv[i + 1];
  return out;
}

export function createProxy({ nextPort, backendPort }) {
  const target = (url) => (isBackendPath(url) ? backendPort : nextPort);

  const server = http.createServer((req, res) => {
    const upstream = http.request(
      { host: "127.0.0.1", port: target(req.url), method: req.method, path: req.url, headers: req.headers },
      (up) => {
        res.writeHead(up.statusCode ?? 502, up.headers);
        up.pipe(res);
      },
    );
    upstream.on("error", () => {
      if (!res.headersSent) res.writeHead(502, { "content-type": "text/plain" });
      res.end("Upstream is not ready\n");
    });
    req.pipe(upstream);
  });

  // WebSocket upgrade: replay the handshake to the upstream, then pipe raw bytes both ways.
  server.on("upgrade", (req, socket, head) => {
    const upstream = net.connect(target(req.url), "127.0.0.1", () => {
      let raw = `${req.method} ${req.url} HTTP/${req.httpVersion}\r\n`;
      for (let i = 0; i < req.rawHeaders.length; i += 2) raw += `${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}\r\n`;
      upstream.write(`${raw}\r\n`);
      if (head?.length) upstream.write(head);
      socket.pipe(upstream);
      upstream.pipe(socket);
    });
    const close = () => {
      socket.destroy();
      upstream.destroy();
    };
    upstream.on("error", close);
    socket.on("error", close);
    socket.on("close", close);
    upstream.on("close", close);
  });
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = parseArgs(process.argv.slice(2));
  const server = createProxy({ nextPort: Number(a.next), backendPort: Number(a.backend) });
  server.listen(Number(a.port), a.host, () => console.log(`proxy listening on ${a.host}:${a.port}`));
}
