/**
 * Local debug ingest proxy for Expo/RN.
 * - Binds 0.0.0.0 so emulators/devices can reach the host via Metro IP
 * - Appends NDJSON to debug-740074.log
 * - Forwards to Cursor's localhost ingest (127.0.0.1:7632)
 */
const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = 7633;
const LOG_PATH = path.join(__dirname, "..", "debug-740074.log");
const UPSTREAM = {
  hostname: "127.0.0.1",
  port: 7632,
  path: "/ingest/df69372f-99b3-43e4-a970-cdfd3afd6daa",
};

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Debug-Session-Id",
};

const server = http.createServer((req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, cors);
    res.end();
    return;
  }

  if (req.method !== "POST") {
    res.writeHead(404, cors);
    res.end();
    return;
  }

  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const body = Buffer.concat(chunks);
    try {
      fs.appendFileSync(LOG_PATH, body.toString("utf8").trim() + "\n");
    } catch (_) {}

    const upstream = http.request(
      {
        ...UPSTREAM,
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Debug-Session-Id": req.headers["x-debug-session-id"] || "740074",
          "Content-Length": body.length,
        },
      },
      (upRes) => {
        upRes.resume();
        res.writeHead(204, cors);
        res.end();
      },
    );
    upstream.on("error", () => {
      res.writeHead(204, cors);
      res.end();
    });
    upstream.write(body);
    upstream.end();
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`[debug-proxy] listening on 0.0.0.0:${PORT} → ${LOG_PATH}`);
});
