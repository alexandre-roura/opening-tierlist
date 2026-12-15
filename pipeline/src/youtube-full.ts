/**
 * Ajoute à chaque opening l'id YouTube de sa chanson complète (`video.youtubeFull`, version « Complète » de la
 * playlist YouTube Music), sans reconstruire les vagues : seul ce champ change. `npm run youtube-full [-- --refresh]`.
 * Recherche par yt-dlp (sans quota), cache dans `.cache/yt-full/`.
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs, promisify } from "node:util";
import { pickFullSong, type SongHit } from "./full-song.ts";
import type { Catalog } from "./model.ts";

const run = promisify(execFile);
const { values } = parseArgs({ options: { refresh: { type: "boolean", default: false } } });
const root = join(import.meta.dirname, "..", "..");
const file = join(root, "catalog", "catalog.json");
const cacheDir = join(import.meta.dirname, "..", ".cache", "yt-full");
await mkdir(cacheDir, { recursive: true });

async function search(query: string): Promise<SongHit[]> {
  const cache = join(cacheDir, `${createHash("sha1").update(query).digest("hex")}.json`);
  if (!values.refresh) {
    const hit = await readFile(cache, "utf8").catch(() => null);
    if (hit !== null) return JSON.parse(hit) as SongHit[];
  }
  // Une recherche par seconde au plus : YouTube bloque les rafales.
  await new Promise((r) => setTimeout(r, 1000));
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
  const { stdout } = await run(
    "yt-dlp",
    ["--flat-playlist", "--playlist-end", "10", "-J", "--no-warnings", "--", url],
    {
      maxBuffer: 20 * 1024 * 1024,
      timeout: 60_000,
    },
  );
  const data = JSON.parse(stdout) as {
    entries?: Array<{
      id?: string;
      title?: string;
      channel?: string;
      duration?: number;
      view_count?: number;
    }>;
  };
  const hits = (data.entries ?? [])
    .filter((e) => e.id && e.title)
    .map((e) => ({
      id: e.id as string,
      title: e.title as string,
      ...(e.channel ? { channel: e.channel } : {}),
      ...(typeof e.duration === "number" ? { duration: e.duration } : {}),
      ...(typeof e.view_count === "number" ? { views: e.view_count } : {}),
    }));
  const tmp = `${cache}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(hits));
  await rename(tmp, cache);
  return hits;
}

const catalog = JSON.parse(await readFile(file, "utf8")) as Catalog;
const todo = catalog.themes.filter((t) => !t.video.youtubeFull || values.refresh);
let found = 0;
for (const [i, t] of todo.entries()) {
  const artists = [...new Set(t.song.artists)];
  try {
    const pick = (hits: SongHit[]) => pickFullSong(hits, t.song.title, artists, t.anime.title);
    // Artiste inconnu : l'anime le remplace dans la recherche.
    const by = artists[0] ?? t.anime.title;
    const id =
      pick(await search(`${by} ${t.song.title}`)) ?? pick(await search(`${t.song.title} ${by} full`));
    // Jamais la même vidéo que le clip : ce serait la version TV.
    if (id && id !== t.video.youtube) {
      t.video.youtubeFull = id;
      found++;
    } else if (values.refresh) delete t.video.youtubeFull;
  } catch (err) {
    console.log(`  ${t.id} : ${(err as Error).message}`);
  }
  if ((i + 1) % 25 === 0) console.log(`${i + 1}/${todo.length}`);
}
const tmp = `${file}.${process.pid}.tmp`;
await writeFile(tmp, `${JSON.stringify(catalog, null, 2)}\n`);
await rename(tmp, file);
console.log(`${found}/${todo.length} openings avec leur chanson complète`);
