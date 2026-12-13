// Télécharge les fichiers de <MEDIA_DIR>/plan.json, un par un, avec reprise. Usage : node server/download.mjs
// Un fichier n'est renommé en <id>.webm qu'une fois complet (taille annoncée atteinte).
import { createWriteStream } from "node:fs";
import { rename, stat, unlink } from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { MEDIA_DIR, UA } from "./config.mjs";
import { readJson, writeJson } from "./io.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const size = async (p) => (await stat(p).catch(() => null))?.size ?? 0;

const plan = await readJson(`${MEDIA_DIR}/plan.json`);
const sourcesPath = `${MEDIA_DIR}/sources.json`;
const sources = await readJson(sourcesPath, {});
const choicesPath = `${MEDIA_DIR}/youtube-choices.json`;
const choices = await readJson(choicesPath, {});
let ok = 0;
const failed = [];

for (const p of plan) {
  if (!p.source) continue;
  const final = `${MEDIA_DIR}/${p.file}`;
  // Déjà là : le fichier AnimeThemes prévu, ou une version 1080p prise sur YouTube (server/youtube.mjs).
  const have = sources[p.id] === p.source || sources[p.id]?.startsWith("youtube:");
  if (have && (await size(final)) > 0) {
    ok++;
    continue;
  }
  // La version YouTube a disparu : on reprend le fichier AnimeThemes, et server/youtube.mjs devra la rechercher.
  if (sources[p.id]?.startsWith("youtube:") && choices[p.id]?.done) {
    choices[p.id].done = false;
    await writeJson(choicesPath, choices);
  }
  const part = `${final}.part`;
  let done = false;
  for (let i = 0; i < 8 && !done; i++) {
    try {
      const have = await size(part);
      const res = await fetch(p.source, {
        headers: { "user-agent": UA, ...(have ? { range: `bytes=${have}-` } : {}) },
      });
      if (res.status === 416) {
        await unlink(part).catch(() => {});
        throw new Error("416, on recommence");
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const resumed = res.status === 206;
      const total = resumed
        ? Number(res.headers.get("content-range")?.split("/")[1])
        : Number(res.headers.get("content-length"));
      await pipeline(Readable.fromWeb(res.body), createWriteStream(part, { flags: resumed ? "a" : "w" }));
      const got = await size(part);
      if (total && got !== total) throw new Error(`incomplet ${got}/${total}`);
      await rename(part, final);
      sources[p.id] = p.source;
      await writeJson(sourcesPath, sources);
      done = true;
      ok++;
      console.log(`[${ok}/${plan.length}] ${p.id} ${p.resolution}p ${(got / 1e6).toFixed(1)} Mo`);
    } catch (e) {
      console.warn(`${p.id}, essai ${i + 1} : ${e.message}`);
      await sleep(Math.min(60000, 4000 * 2 ** i));
    }
  }
  if (!done) failed.push(p.id);
  await sleep(500);
}
console.log(`Fini : ${ok} présents, ${failed.length} en échec${failed.length ? ` : ${failed.join(", ")}` : ""}`);
