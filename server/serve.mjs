// Serveur local : les vidéos (/media/<id>.webm, avec Range, ETag et CORS) et l'app construite (/opening-tierlist/).
// Écoute seulement sur 127.0.0.1 : l'accès extérieur et le HTTPS passent par le tunnel. Usage : node server/serve.mjs
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { pipeline } from "node:stream";
import { extname, join } from "node:path";
import { APP_DIST, MEDIA_DIR, PORT } from "./config.mjs";
import { corsFor, etagFor, inside, MEDIA_NAME, matchesEtag, parseRange, rangeStillValid } from "./lib.mjs";

const APP_BASE = "/opening-tierlist/";
/** Flux de fichier ouverts en même temps, au plus (au-delà : 503). Deux joueurs n'en ouvrent que quelques-uns. */
const MAX_STREAMS = Number(process.env.OT_MAX_STREAMS ?? 24);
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
const BASE_HEADERS = { "x-content-type-options": "nosniff", vary: "origin" };

let streams = 0;

/** Une ligne de journal par requête média ou par erreur (le superviseur l'écrit dans serveur.log). */
function log(req, status, bytes = 0) {
  const who = req.headers["x-forwarded-for"] ?? "-";
  console.log(`${new Date().toISOString()} ${who} ${req.method} ${req.url.slice(0, 200)} ${status} ${bytes}`);
}

async function sendFile(req, res, path, extra) {
  const st = await stat(path).catch(() => null);
  if (!st?.isFile()) return false;
  const etag = etagFor(st);
  const type = TYPES[extname(path).toLowerCase()] ?? "application/octet-stream";
  const headers = {
    ...extra,
    "content-type": type,
    "accept-ranges": "bytes",
    etag,
    "last-modified": st.mtime.toUTCString(),
  };
  if (matchesEtag(req.headers["if-none-match"], etag)) {
    res.writeHead(304, headers).end();
    return 304;
  }
  const range = rangeStillValid(req.headers["if-range"], etag, st.mtime)
    ? parseRange(req.headers.range, st.size)
    : null;
  if (range === "unsatisfiable") {
    res.writeHead(416, { ...headers, "content-range": `bytes */${st.size}` }).end();
    return 416;
  }
  const start = range?.start ?? 0;
  const end = range?.end ?? st.size - 1;
  const status = range ? 206 : 200;
  const length = st.size === 0 ? 0 : end - start + 1;
  if (req.method === "HEAD" || length === 0) {
    res.writeHead(status, { ...headers, ...(range ? { "content-range": `bytes ${start}-${end}/${st.size}` } : {}), "content-length": length }).end();
    return status;
  }
  // Le client est parti pendant la lecture du disque : pipeline lèverait une erreur et la place ne serait jamais rendue.
  if (res.destroyed || req.socket.destroyed) return 499;
  if (streams >= MAX_STREAMS) {
    res.writeHead(503, { ...headers, "retry-after": "2", "content-length": 0 }).end();
    return 503;
  }
  res.writeHead(status, {
    ...headers,
    ...(range ? { "content-range": `bytes ${start}-${end}/${st.size}` } : {}),
    "content-length": length,
  });
  res.sentBytes = length;
  streams++;
  const file = createReadStream(path, { start, end });
  // Rendue une seule fois, à la fin du fichier ou à la coupure : une réponse encore en file sur une connexion morte ne finit jamais.
  let held = true;
  const release = () => {
    if (held) streams--;
    held = false;
    req.socket.off("close", cut);
  };
  const cut = () => {
    release();
    file.destroy();
  };
  req.socket.once("close", cut);
  // pipeline ferme le fichier si le client coupe, et transforme une erreur de lecture en coupure propre.
  pipeline(file, res, (err) => {
    release();
    if (err && err.code !== "ERR_STREAM_PREMATURE_CLOSE") console.error(`${path} : ${err.message}`);
  });
  return status;
}

const server = createServer(async (req, res) => {
  const cors = corsFor(req.headers.origin);
  const h = { ...BASE_HEADERS, ...cors };
  try {
    if (req.method === "OPTIONS") return res.writeHead(204, h).end();
    if (req.method !== "GET" && req.method !== "HEAD") {
      return res.writeHead(405, { ...h, allow: "GET, HEAD, OPTIONS" }).end();
    }
    const path = new URL(req.url, "http://local").pathname;

    if (path === "/" || path === "/opening-tierlist") return res.writeHead(302, { ...h, location: APP_BASE }).end();
    if (path === "/health") return res.writeHead(200, { ...h, "content-type": "text/plain" }).end("ok");

    if (path.startsWith("/media/")) {
      const name = path.slice("/media/".length);
      const file = MEDIA_NAME.test(name) ? inside(MEDIA_DIR, name) : null;
      const status = file && (await sendFile(req, res, file, { ...h, "cache-control": "public, max-age=3600" }));
      if (!status) res.writeHead(404, h).end();
      log(req, status || 404, res.sentBytes ?? 0);
      return;
    }

    if (path.startsWith(APP_BASE)) {
      const rel = path.slice(APP_BASE.length) || "index.html";
      const file = inside(APP_DIST, rel);
      if (file === null) {
        res.writeHead(400, h).end();
        return log(req, 400);
      }
      const cache = rel.startsWith("assets/")
        ? { "cache-control": "public, max-age=31536000, immutable" }
        : { "cache-control": "no-cache" };
      if (await sendFile(req, res, file, { ...h, ...cache })) return;
      // Route de l'app (SPA) : on renvoie index.html.
      if (!extname(rel) && (await sendFile(req, res, join(APP_DIST, "index.html"), { ...h, "cache-control": "no-cache" }))) return;
    }
    res.writeHead(404, h).end();
  } catch (e) {
    console.error(`${new Date().toISOString()} ${req.method} ${req.url.slice(0, 200)} : ${e.message}`);
    if (!res.headersSent) res.writeHead(500, h).end();
    else res.destroy();
  }
});

server.maxConnections = 200;
server.headersTimeout = 20_000;
server.requestTimeout = 30_000;
server.keepAliveTimeout = 10_000;
server.on("error", (e) => {
  // Port déjà pris (ancien serveur encore en vie) ou autre : on sort, le superviseur relancera plus tard.
  console.error(`${new Date().toISOString()} écoute impossible : ${e.message}`);
  process.exit(1);
});
process.on("uncaughtException", (e) => {
  console.error(`${new Date().toISOString()} erreur fatale : ${e.stack ?? e.message}`);
  process.exit(1);
});
// Lancé par le superviseur : s'arrêter avec lui, pour ne jamais laisser un serveur orphelin sur le port.
if (process.connected) process.on("disconnect", () => process.exit(0));
server.listen(PORT, "127.0.0.1", () => console.log(`Serveur prêt sur http://127.0.0.1:${PORT}${APP_BASE}`));
