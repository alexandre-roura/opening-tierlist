// Pour les openings sans 1080p chez AnimeThemes : cherche sur YouTube une version 1080p de même durée
// (version TV, à ±5 s du fichier AnimeThemes), et la télécharge en webm (VP9 + Opus) à la place.
// Le fichier AnimeThemes plus petit est gardé dans <MEDIA_DIR>/../animethemes-sous-1080p/.
// Usage : node server/youtube.mjs [--dry]   (--dry : choisit sans télécharger)
import { execFile } from "node:child_process";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { CATALOG, MEDIA_DIR } from "./config.mjs";

const run = promisify(execFile);
const dry = process.argv.includes("--dry");
const YT = ["--js-runtimes", "node", "--no-warnings"];
const TOLERANCE = 5;
const KEEP = join(MEDIA_DIR, "..", "animethemes-sous-1080p");

const catalog = JSON.parse(await readFile(CATALOG, "utf8"));
const themes = new Map(catalog.themes.map((t) => [t.id, t]));
const plan = JSON.parse(await readFile(`${MEDIA_DIR}/plan.json`, "utf8"));
const sourcesPath = `${MEDIA_DIR}/sources.json`;
const choicesPath = `${MEDIA_DIR}/youtube-choices.json`;
const choices = JSON.parse(await readFile(choicesPath, "utf8").catch(() => "{}"));

async function duration(path) {
  const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path]);
  return Number(stdout.trim());
}

async function info(id) {
  try {
    const { stdout } = await run("yt-dlp", [...YT, "-J", "--skip-download", `https://www.youtube.com/watch?v=${id}`], {
      maxBuffer: 1 << 26,
    });
    const j = JSON.parse(stdout);
    const vp9 = j.formats.filter((f) => (f.height ?? 0) >= 1080 && /^vp0?9/.test(f.vcodec ?? ""));
    return { id, title: j.title, channel: j.channel, duration: j.duration, views: j.view_count ?? 0, vp9: vp9.length > 0 };
  } catch {
    return null;
  }
}

async function search(q, n = 8) {
  try {
    // `ytsearchN:` renvoie 0 résultat avec yt-dlp 2026.12.06 ; la page de résultats marche.
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
    const { stdout } = await run("yt-dlp", [...YT, "--flat-playlist", "--playlist-end", String(n), "--print", "id", url]);
    return stdout.split(/\r?\n/).filter((id) => /^[\w-]{11}$/.test(id));
  } catch {
    return [];
  }
}

const NICE = /creditless|textless|non.?credit|ノンクレジット|\bNC\b|clean|official|公式/i;
const BAD =
  /full|lyrics|cover|piano|amv|reaction|nightcore|8.?bit|remix|instrumental|karaoke|歌ってみた|60\s?fps|upscal|ai\s?remaster|interpolat/i;
/** Openings anciens : on garde AnimeThemes (une « 1080p » YouTube y serait un agrandissement). Choix d'Alexandre. */
const OLD_BEFORE = 2010;

const norm = (s) => (s ?? "").toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "");
/** La vidéo parle bien de cet anime ou de cette chanson (évite « Another » pour « Ajin »). */
function relevant(t, title) {
  const v = norm(title);
  const words = [t.anime.title, ...t.anime.title.split(/[\s:!?.,-]+/), t.song.title]
    .map(norm)
    .filter((w) => w.length >= 4);
  return words.some((w) => v.includes(w));
}

const sources = JSON.parse(await readFile(sourcesPath, "utf8"));
const low = plan.filter((p) => p.source && (p.resolution ?? 0) < 1080);
console.log(`${low.length} openings sous 1080p chez AnimeThemes`);
await mkdir(KEEP, { recursive: true });

for (const p of low) {
  if (choices[p.id]?.done) continue;
  const t = themes.get(p.id);
  if ((t.year ?? 0) < OLD_BEFORE) {
    console.log(`- ${p.id} : opening de ${t.year}, on garde ${p.resolution}p AnimeThemes`);
    choices[p.id] = { animethemes: { resolution: p.resolution }, chosen: null, reason: "ancien", done: true };
    continue;
  }
  const local = `${MEDIA_DIR}/${p.file}`;
  const keep = join(KEEP, p.file);
  const atFile = (await stat(keep).catch(() => null)) ? keep : local;
  const ref = await duration(atFile).catch(() => NaN);
  if (!Number.isFinite(ref)) {
    console.log(`- ${p.id} : fichier AnimeThemes absent, à relancer après le téléchargement`);
    continue;
  }
  const kind = t.kind === "ED" ? "ending" : "opening";
  const ids = new Set([
    ...(t.video.youtube ? [t.video.youtube] : []),
    ...(await search(`${t.anime.title} ${kind} ${t.sequence ?? 1} creditless 1080p`)),
    ...(await search(`${t.anime.title} ${kind} ${t.sequence ?? 1} ${t.song.title}`)),
  ]);
  const ok = [];
  for (const id of ids) {
    const i = await info(id);
    if (!i?.vp9 || Math.abs(i.duration - ref) > TOLERANCE || BAD.test(i.title)) continue;
    if (id !== t.video.youtube && !relevant(t, i.title)) continue;
    ok.push(i);
  }
  ok.sort((a, b) => Number(NICE.test(b.title)) - Number(NICE.test(a.title)) || b.views - a.views);
  const best = ok[0];
  choices[p.id] = { animethemes: { resolution: p.resolution, duration: ref }, candidates: ok, chosen: best?.id ?? null };
  if (!best) {
    console.log(`- ${p.id} : pas de 1080p YouTube de même durée (${ref.toFixed(0)} s), on garde ${p.resolution}p`);
    choices[p.id].done = true;
  } else if (!dry) {
    const tmp = join(MEDIA_DIR, `${p.id}.yt`);
    await run(
      "yt-dlp",
      [...YT, "-f", "bv*[height>=1080][height<=1080][vcodec^=vp]+ba[acodec=opus]", "--merge-output-format", "webm",
        "-o", `${tmp}.%(ext)s`, `https://www.youtube.com/watch?v=${best.id}`],
      { maxBuffer: 1 << 26 },
    );
    if (atFile === local) await rename(local, keep);
    await rename(`${tmp}.webm`, local);
    sources[p.id] = `youtube:${best.id}`;
    await writeFile(sourcesPath, JSON.stringify(sources, null, 1));
    choices[p.id].done = true;
    console.log(`+ ${p.id} : YouTube ${best.id} « ${best.title} » (${best.channel}), ${best.duration} s`);
  } else {
    console.log(`? ${p.id} : choisirait ${best.id} « ${best.title} » (${best.channel}), ${best.duration} s / ${ref.toFixed(0)} s`);
  }
  await writeFile(choicesPath, JSON.stringify(choices, null, 1));
}
