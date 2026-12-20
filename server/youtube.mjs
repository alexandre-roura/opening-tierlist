// Pour les openings sans 1080p chez AnimeThemes : cherche sur YouTube une version 1080p de même durée
// (version TV, à ±5 s du fichier AnimeThemes), et la télécharge en webm (VP9 + Opus) à la place.
// Le fichier AnimeThemes plus petit est gardé dans <MEDIA_DIR>/../animethemes-sous-1080p/.
// L'essai note ses choix dans youtube-choices.json : le vrai passage télécharge exactement ce qui a été relu, et un
// essai interrompu reprend où il en était.
// Usage : node server/youtube.mjs [--dry] [--skip=Id1,Id2]   (--dry : choisit sans télécharger)
import { execFile } from "node:child_process";
import { copyFile, mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { CATALOG, MEDIA_DIR } from "./config.mjs";
import { readJson, writeJson } from "./io.mjs";
import { sameDuration } from "./lib.mjs";

const run = promisify(execFile);
const dry = process.argv.includes("--dry");
// --skip=A,B : openings dont on garde AnimeThemes (choix YouTube relu et refusé, ex. une autre série du même nom).
const skipIds = new Set((process.argv.find((a) => a.startsWith("--skip="))?.slice(7) ?? "").split(",").filter(Boolean));
const YT = ["--js-runtimes", "node", "--no-warnings"];
const TOLERANCE = 5;
const KEEP = join(MEDIA_DIR, "..", "animethemes-sous-1080p");
/** Téléchargements en cours hors de MEDIA_DIR : rien de partiel n'est jamais servi par le miroir. */
const WORK = join(MEDIA_DIR, "..", "youtube-en-cours");

const catalog = await readJson(CATALOG);
const themes = new Map(catalog.themes.map((t) => [t.id, t]));
const plan = await readJson(`${MEDIA_DIR}/plan.json`);
const sourcesPath = `${MEDIA_DIR}/sources.json`;
const choicesPath = `${MEDIA_DIR}/youtube-choices.json`;
const choices = await readJson(choicesPath, {});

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

/** Applique `fn` à chaque élément, `size` à la fois, dans l'ordre. */
async function inBatches(items, size, fn) {
  const out = [];
  for (let k = 0; k < items.length; k += size) out.push(...(await Promise.all(items.slice(k, k + size).map(fn))));
  return out;
}

const NICE = /creditless|textless|non.?credit|ノンクレジット|\bNC\b|clean|official|公式/i;
const BAD =
  /\bfull\b|lyrics|cover|piano|amv|reaction|nightcore|8.?bit|remix|instrumental|karaoke|歌ってみた|60\s?fps|upscal|ai\s?remaster|interpolat|english|\bdub|doblaje|\bsub\b|subs?\s*(?:español|espanol|eng|fr|pt|indo)|subtitulad|legendad|vostfr|music\s*video|\bmv\b|fan.?made|edit\b|concept/i;
/** Openings anciens : on garde AnimeThemes (une « 1080p » YouTube y serait un agrandissement). Choix d'Alexandre. */
const OLD_BEFORE = 2010;

const norm = (s) => (s ?? "").toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "");
/** La vidéo parle bien de cet anime ou de cette chanson (évite « Another » pour « Ajin »). */
function relevant(t, title) {
  const v = norm(title);
  const words = [t.anime.title, ...t.anime.title.split(/[\s:!?.,-]+/), t.song.title]
    .map(norm)
    .filter((w) => w.length >= 4);
  // The anime's opening itself, not the artist's music video: the title must say it is an opening.
  const isOp = /\bop\s*\d*\b|opening|ending|\bed\s*\d*\b|オープニング|エンディング|ノンクレジット|creditless|textless/i.test(title);
  // "Opening 7" for OP13: a title that numbers another opening is another opening.
  const n = title.match(/(?:\bop(?:ening)?|\bed|ending)\s*#?\s*(\d{1,2})\b/i);
  if (n && Number(n[1]) !== (t.sequence ?? 1)) return false;
  return isOp && words.some((w) => v.includes(w));
}

/** Télécharge une vidéo YouTube (VP9 + Opus, 1080p au plus, `min` au moins) et rend le chemin du webm complet. */
async function fetchWebm(id, youtube, min) {
  const tmp = join(WORK, `${id}.yt`);
  await run(
    "yt-dlp",
    [...YT, "-f", `bv*[height>=${min}][height<=1080][vcodec^=vp]+ba[acodec=opus]`, "--merge-output-format", "webm",
      "-o", `${tmp}.%(ext)s`, "--", `https://www.youtube.com/watch?v=${youtube}`],
    { maxBuffer: 1 << 26 },
  );
  return `${tmp}.webm`;
}

/** Opening écrit à la main : la meilleure image jusqu'à 1080p, réencodée en VP9 quand YouTube ne l'a qu'en H.264. */
async function fetchManual(id, youtube, duration) {
  const tmp = join(WORK, `${id}.yt`);
  await run(
    "yt-dlp",
    [...YT, "-f", "bv*[height<=1080]+ba[acodec=opus]", "-S", "res,vcodec:vp9", "--merge-output-format", "mkv",
      "-o", `${tmp}.%(ext)s`, "--", `https://www.youtube.com/watch?v=${youtube}`],
    { maxBuffer: 1 << 26 },
  );
  const { stdout } = await run("ffprobe", [
    "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_name", "-of", "csv=p=0", `${tmp}.mkv`,
  ]);
  const video = stdout.trim() === "vp9" ? ["-c:v", "copy"] : ["-c:v", "libvpx-vp9", "-crf", "28", "-b:v", "0", "-row-mt", "1", "-cpu-used", "3"];
  const cut = duration ? ["-t", String(duration)] : [];
  await run("ffmpeg", ["-v", "error", "-y", "-i", `${tmp}.mkv`, ...cut, ...video, "-c:a", "copy", `${tmp}.webm`], { maxBuffer: 1 << 26 });
  return `${tmp}.webm`;
}

async function cleanWork(id) {
  for (const f of await readdir(WORK).catch(() => []))
    if (f.startsWith(`${id}.yt`)) await rm(join(WORK, f), { force: true }).catch(() => {});
}

const sources = await readJson(sourcesPath, {});
const low = plan.filter((p) => p.source && (p.resolution ?? 0) < 1080);
console.log(`${low.length} openings sous 1080p chez AnimeThemes`);
await mkdir(KEEP, { recursive: true });
await mkdir(WORK, { recursive: true });
const failed = [];

// Openings écrits à la main (hors AnimeThemes) : la vidéo YouTube de curation.yaml, déjà relue.
for (const p of plan.filter((p) => p.youtube)) {
  const local = `${MEDIA_DIR}/${p.file}`;
  if (sources[p.id] === `youtube:${p.youtube}` && (await stat(local).catch(() => null))?.size > 0) continue;
  if (dry) {
    console.log(`? ${p.id} : prendrait ${p.youtube} (curation.yaml)`);
    continue;
  }
  try {
    await rename(await fetchManual(p.id, p.youtube, p.duration), local);
    sources[p.id] = `youtube:${p.youtube}`;
    await writeJson(sourcesPath, sources);
    console.log(`+ ${p.id} : YouTube ${p.youtube} (curation.yaml)`);
  } catch (e) {
    failed.push(p.id);
    console.warn(`! ${p.id} : téléchargement YouTube raté (${e.message.split("\n")[0]})`);
  } finally {
    await cleanWork(p.id);
  }
}

for (const p of low) {
  if (choices[p.id]?.done) continue;
  if (skipIds.has(p.id)) {
    console.log(`- ${p.id} : choix YouTube refusé à la relecture, on garde ${p.resolution}p AnimeThemes`);
    continue;
  }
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
  const reviewed = choices[p.id]?.candidates;
  const ids = reviewed ? new Set() : new Set([
    ...(t.video.youtube ? [t.video.youtube] : []),
    ...(await search(`${t.anime.title} ${kind} ${t.sequence ?? 1} creditless 1080p`)),
    ...(await search(`${t.anime.title} ${kind} ${t.sequence ?? 1} ${t.song.title}`)),
  ]);
  const ok = reviewed ? [...reviewed] : [];
  const infos = await inBatches([...ids], 4, info);
  const unread = infos.filter((i) => i === null).length;
  if (unread) console.log(`  ${p.id} : ${unread} vidéos sur ${ids.size} illisibles`);
  for (const i of infos) {
    if (!i?.vp9 || !sameDuration(i.duration, ref, TOLERANCE) || BAD.test(i.title)) continue;
    if (!relevant(t, i.title)) continue;
    ok.push(i);
  }
  ok.sort((a, b) => Number(NICE.test(b.title)) - Number(NICE.test(a.title)) || b.views - a.views);
  const best = ok[0];
  choices[p.id] = { animethemes: { resolution: p.resolution, duration: ref }, candidates: ok, chosen: best?.id ?? null };
  if (!best) {
    console.log(`- ${p.id} : pas de 1080p YouTube de même durée (${ref.toFixed(0)} s), on garde ${p.resolution}p`);
    choices[p.id].done = true;
  } else if (!dry) {
    try {
      const webm = await fetchWebm(p.id, best.id, 1080);
      // On garde le fichier AnimeThemes (copie), puis on remplace d'un seul renommage : jamais d'opening sans fichier.
      if (atFile === local) await copyFile(local, keep);
      await rename(webm, local);
      sources[p.id] = `youtube:${best.id}`;
      await writeJson(sourcesPath, sources);
      choices[p.id].done = true;
      console.log(`+ ${p.id} : YouTube ${best.id} « ${best.title} » (${best.channel}), ${best.duration} s`);
    } catch (e) {
      failed.push(p.id);
      console.warn(`! ${p.id} : téléchargement YouTube raté (${e.message.split("\n")[0]}), on garde AnimeThemes`);
    } finally {
      await cleanWork(p.id);
    }
  } else {
    console.log(`? ${p.id} : choisirait ${best.id} « ${best.title} » (${best.channel}), ${best.duration} s / ${ref.toFixed(0)} s`);
  }
  await writeJson(choicesPath, choices);
}
if (failed.length) console.log(`En échec (à relancer) : ${failed.join(", ")}`);
