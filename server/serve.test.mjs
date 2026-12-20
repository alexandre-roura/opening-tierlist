// Test d'intégration de server/serve.mjs sur un port libre (jamais 8787), avec des dossiers temporaires.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { connect, createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), "ot-serve-"));
const media = join(tmp, "media");
const dist = join(tmp, "dist");
mkdirSync(media);
mkdirSync(join(dist, "assets"), { recursive: true });
mkdirSync(join(tmp, "dist-old"));
writeFileSync(join(media, "Abc-OP1.webm"), Buffer.alloc(1000, 7));
writeFileSync(join(media, "Abc-OP1.yt.f248.webm"), "partiel");
writeFileSync(join(dist, "index.html"), "<!doctype html>app");
writeFileSync(join(dist, "assets", "a.js"), "js");
writeFileSync(join(tmp, "dist-old", "secret.txt"), "secret");

let child;
let base;

const freePort = () =>
  new Promise((ok) => {
    const s = createServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => ok(port));
    });
  });

before(async () => {
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, [join(here, "serve.mjs")], {
    env: { ...process.env, OT_PORT: String(port), OT_MEDIA_DIR: media, OT_APP_DIST: dist },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise((ok, ko) => {
    child.stdout.on("data", (d) => String(d).includes("prêt") && ok());
    child.on("exit", (c) => ko(new Error(`serveur arrêté (${c})`)));
  });
});

after(() => {
  child?.kill();
  rmSync(tmp, { recursive: true, force: true });
});

test("sert un média entier puis un intervalle", async () => {
  const full = await fetch(`${base}/media/Abc-OP1.webm`);
  assert.equal(full.status, 200);
  assert.equal((await full.arrayBuffer()).byteLength, 1000);
  assert.equal(full.headers.get("x-content-type-options"), "nosniff");
  const etag = full.headers.get("etag");
  assert.ok(etag);

  const part = await fetch(`${base}/media/Abc-OP1.webm`, { headers: { range: "bytes=10-19" } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get("content-range"), "bytes 10-19/1000");
  assert.equal((await part.arrayBuffer()).byteLength, 10);

  const cached = await fetch(`${base}/media/Abc-OP1.webm`, { headers: { "if-none-match": etag } });
  assert.equal(cached.status, 304);

  const stale = await fetch(`${base}/media/Abc-OP1.webm`, { headers: { range: "bytes=0-9", "if-range": '"ancien"' } });
  assert.equal(stale.status, 200);
  await stale.arrayBuffer();

  const bad = await fetch(`${base}/media/Abc-OP1.webm`, { headers: { range: "bytes=5000-" } });
  assert.equal(bad.status, 416);
});

test("refuse les fichiers intermédiaires et la traversée", async () => {
  for (const p of [
    "/media/Abc-OP1.yt.f248.webm",
    "/media/..%2fdist%2findex.html",
    "/media/%E0",
    "/opening-tierlist/..%5cdist-old%5csecret.txt",
    "/opening-tierlist/../dist-old/secret.txt",
    "/opening-tierlist/%2e%2e/dist-old/secret.txt",
  ]) {
    const r = await fetch(base + p);
    assert.ok([400, 404].includes(r.status), `${p} → ${r.status}`);
    assert.ok(!(await r.text()).includes("secret"), p);
  }
});

test("app, SPA et en-têtes", async () => {
  const idx = await fetch(`${base}/opening-tierlist/`);
  assert.equal(idx.status, 200);
  assert.equal(idx.headers.get("cache-control"), "no-cache");
  assert.match(await idx.text(), /app/);
  const spa = await fetch(`${base}/opening-tierlist/partie`);
  assert.equal(spa.status, 200);
  await spa.text();
  const asset = await fetch(`${base}/opening-tierlist/assets/a.js`);
  assert.match(asset.headers.get("cache-control"), /immutable/);
  await asset.text();
  const post = await fetch(`${base}/media/Abc-OP1.webm`, { method: "POST" });
  assert.equal(post.status, 405);
  assert.equal(post.headers.get("allow"), "GET, HEAD, OPTIONS");
});

test("CORS seulement pour les origines connues", async () => {
  const ok = await fetch(`${base}/media/Abc-OP1.webm`, { method: "HEAD", headers: { origin: "https://alexandre-roura.github.io" } });
  assert.equal(ok.headers.get("access-control-allow-origin"), "https://alexandre-roura.github.io");
  const no = await fetch(`${base}/media/Abc-OP1.webm`, { method: "HEAD", headers: { origin: "https://evil.example" } });
  assert.equal(no.headers.get("access-control-allow-origin"), null);
});

test("un client qui coupe ne fait pas tomber le serveur", async () => {
  const ac = new AbortController();
  const r = await fetch(`${base}/media/Abc-OP1.webm`, { signal: ac.signal });
  ac.abort();
  await r.body?.cancel().catch(() => {});
  const health = await fetch(`${base}/health`);
  assert.equal(await health.text(), "ok");
});

for (const queued of [1, 4]) test(`un client qui coupe avant la réponse rend sa place (${queued} en file)`, async () => {
  const { port } = new URL(base);
  const leave = () =>
    new Promise((ok) => {
      const s = connect(Number(port), "127.0.0.1", () => {
        // Demandes en file puis coupure sèche : la connexion est morte quand le serveur va répondre.
        s.write("GET /media/Abc-OP1.webm HTTP/1.1\r\nHost: x\r\n\r\n".repeat(queued), () => s.resetAndDestroy());
      });
      s.on("error", () => {});
      s.on("close", ok);
    });
  for (let i = 0; i < 15; i++) await Promise.all(Array.from({ length: 20 }, leave));
  await new Promise((ok) => setTimeout(ok, 300));
  const r = await fetch(`${base}/media/Abc-OP1.webm`);
  assert.equal(r.status, 200);
  await r.arrayBuffer();
});
