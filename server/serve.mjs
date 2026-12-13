// Serveur local : les vidéos (/media/<id>.webm, avec Range et CORS) et l'app construite (/opening-tierlist/).
// Écoute seulement sur 127.0.0.1 : l'accès extérieur et le HTTPS passent par le tunnel. Usage : node server/serve.mjs
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { APP_DIST, MEDIA_DIR, PORT } from "./config.mjs";

const APP_BASE = "/opening-tierlist/";
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".webm": "video/webm",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, HEAD, OPTIONS",
  "access-control-allow-headers": "range",
  "access-control-expose-headers": "content-length, content-range, accept-ranges",
};

/** Chemin sûr sous `root`, ou null si la requête en sort. */
function inside(root, rel) {
  const p = normalize(join(root, decodeURIComponent(rel)));
  return p.startsWith(normalize(root)) ? p : null;
}

async function sendFile(req, res, path, extra = {}) {
  const st = await stat(path).catch(() => null);
  if (!st?.isFile()) return false;
  const type = TYPES[extname(path).toLowerCase()] ?? "application/octet-stream";
  const headers = { ...cors, ...extra, "content-type": type, "accept-ranges": "bytes", "last-modified": st.mtime.toUTCString() };
  const range = req.headers.range?.match(/^bytes=(\d*)-(\d*)$/);
  if (range) {
    let start = range[1] === "" ? st.size - Number(range[2]) : Number(range[1]);
    let end = range[1] !== "" && range[2] !== "" ? Number(range[2]) : st.size - 1;
    start = Math.max(0, start);
    end = Math.min(end, st.size - 1);
    if (start > end || start >= st.size) {
      res.writeHead(416, { ...headers, "content-range": `bytes */${st.size}` }).end();
      return true;
    }
    res.writeHead(206, { ...headers, "content-range": `bytes ${start}-${end}/${st.size}`, "content-length": end - start + 1 });
    if (req.method === "HEAD") return res.end(), true;
    createReadStream(path, { start, end }).pipe(res);
    return true;
  }
  res.writeHead(200, { ...headers, "content-length": st.size });
  if (req.method === "HEAD") return res.end(), true;
  createReadStream(path).pipe(res);
  return true;
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://local");
    if (req.method === "OPTIONS") return res.writeHead(204, cors).end();
    if (req.method !== "GET" && req.method !== "HEAD") return res.writeHead(405, cors).end();
    const path = url.pathname;

    if (path === "/" || path === "/opening-tierlist") return res.writeHead(302, { location: APP_BASE }).end();
    if (path === "/health") return res.writeHead(200, { ...cors, "content-type": "text/plain" }).end("ok");

    if (path.startsWith("/media/")) {
      const name = path.slice("/media/".length);
      const file = /^[^/\\]+\.webm$/.test(decodeURIComponent(name)) ? inside(MEDIA_DIR, name) : null;
      if (file && (await sendFile(req, res, file, { "cache-control": "public, max-age=604800" }))) return;
      return res.writeHead(404, cors).end();
    }

    if (path.startsWith(APP_BASE)) {
      const rel = path.slice(APP_BASE.length) || "index.html";
      const file = inside(APP_DIST, rel);
      const immutable = rel.startsWith("assets/") ? { "cache-control": "public, max-age=31536000, immutable" } : { "cache-control": "no-cache" };
      if (file && (await sendFile(req, res, file, immutable))) return;
      // Route de l'app (SPA) : on renvoie index.html.
      if (!extname(rel) && (await sendFile(req, res, join(APP_DIST, "index.html"), { "cache-control": "no-cache" }))) return;
    }
    res.writeHead(404, cors).end();
  } catch (e) {
    console.error(e);
    if (!res.headersSent) res.writeHead(500).end();
    else res.destroy();
  }
});

server.listen(PORT, "127.0.0.1", () => console.log(`Serveur prêt sur http://127.0.0.1:${PORT}${APP_BASE}`));
