// Vérifie le dossier des vidéos : un fichier par opening du catalogue, complet, lisible, à la bonne résolution,
// sans doublon ni fichier en trop. Écrit <MEDIA_DIR>/verify-report.md. Usage : node server/verify.mjs [--deep] [--reports <export.json>]
// --deep décode chaque vidéo en entier avec ffmpeg (plus long) pour trouver les fichiers abîmés.
// --reports ajoute les signalements d'un export de l'app (Paramètres, « Exporter »).
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readdir, stat, writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import { CATALOG, MEDIA_DIR } from "./config.mjs";
import { readJson } from "./io.mjs";
import { describeReports, readReports } from "./lib.mjs";

const run = promisify(execFile);
const deep = process.argv.includes("--deep");
const catalog = await readJson(CATALOG);
const reportsAt = process.argv.findIndex((a) => a === "--reports" || a.startsWith("--reports="));
let reports = null;
if (reportsAt !== -1) {
  const file = process.argv[reportsAt].slice("--reports=".length) || process.argv[reportsAt + 1];
  if (!file || file.startsWith("--")) throw new Error("--reports attend un fichier : l'export JSON de l'app");
  reports = describeReports(readReports(await readJson(file)), catalog);
}
const plan = await readJson(`${MEDIA_DIR}/plan.json`);
const sources = await readJson(`${MEDIA_DIR}/sources.json`, {});
const planById = new Map(plan.map((p) => [p.id, p]));
const files = new Set((await readdir(MEDIA_DIR)).filter((f) => f.endsWith(".webm")));

const hash = (path) =>
  new Promise((ok, ko) => {
    const h = createHash("sha256");
    createReadStream(path).on("data", (d) => h.update(d)).on("end", () => ok(h.digest("hex"))).on("error", ko);
  });

const rows = [];
const problems = [];
const byHash = new Map();
/** Deux fichiers de tailles différentes ne sont pas identiques : seules les tailles en double sont lues en entier. */
const bySize = new Map();
const bySource = new Map();

for (const t of catalog.themes) {
  const file = `${t.id}.webm`;
  const p = planById.get(t.id);
  const row = { id: t.id, expected: p?.resolution ?? null, status: "ok", notes: [] };
  rows.push(row);
  const reported = reports?.notes.get(t.id);
  if (reported) row.notes.push(`signalé : ${reported.join(" + ")}`);
  if (!files.has(file)) {
    row.status = "manquant";
    problems.push(`${t.id} : fichier manquant`);
    continue;
  }
  files.delete(file);
  const path = `${MEDIA_DIR}/${file}`;
  row.size = (await stat(path)).size;
  try {
    const { stdout } = await run("ffprobe", [
      "-v", "error", "-select_streams", "v:0",
      "-show_entries", "stream=width,height,codec_name:format=duration",
      "-of", "json", path,
    ]);
    const j = JSON.parse(stdout);
    row.height = j.streams?.[0]?.height;
    row.duration = Number(j.format?.duration);
  } catch (e) {
    row.status = "illisible";
    problems.push(`${t.id} : ffprobe échoue (${e.message.split("\n")[0]})`);
    continue;
  }
  if (!row.height) {
    row.status = "illisible";
    problems.push(`${t.id} : pas de piste vidéo`);
  }
  // Version TV attendue (environ 1 min 30) : jamais une version longue de 4 min.
  if (!(row.duration >= 45 && row.duration <= 150)) {
    row.status = "suspect";
    problems.push(`${t.id} : durée ${row.duration?.toFixed(0)} s, hors de la version TV (45 à 150 s)`);
  } else if (row.duration > 110) row.notes.push(`un peu long (${row.duration.toFixed(0)} s)`);
  if (row.size < 1e6) {
    row.status = "suspect";
    problems.push(`${t.id} : ${row.size} octets seulement`);
  }
  if (p?.resolution && row.height && row.height < Math.min(p.resolution, 1080) - 8) {
    row.status = "suspect";
    problems.push(`${t.id} : ${row.height}p alors que ${p.resolution}p était prévu`);
  }
  if (deep) {
    const { stderr } = await run("ffmpeg", ["-v", "error", "-i", path, "-f", "null", "-"], {
      maxBuffer: 1 << 24,
    }).catch((e) => e);
    if (stderr?.trim()) {
      row.status = "abîmé";
      problems.push(`${t.id} : erreurs au décodage (${stderr.trim().split("\n")[0]})`);
    }
  }
  bySize.set(row.size, [...(bySize.get(row.size) ?? []), t.id]);
  const src = sources[t.id];
  if (src) bySource.set(src, [...(bySource.get(src) ?? []), t.id]);
  if (src?.startsWith("youtube:")) row.notes.push(`YouTube ${src.slice(8)}`);
  else if (src && p?.source && src !== p.source) row.notes.push("source différente du plan");
}

for (const ids of bySize.values())
  if (ids.length > 1)
    for (const id of ids) {
      const h = await hash(`${MEDIA_DIR}/${id}.webm`);
      byHash.set(h, [...(byHash.get(h) ?? []), id]);
    }
for (const ids of byHash.values()) if (ids.length > 1) problems.push(`Doublon (même contenu) : ${ids.join(", ")}`);
for (const [src, ids] of bySource) if (ids.length > 1) problems.push(`Doublon (même source ${src}) : ${ids.join(", ")}`);
for (const f of files) problems.push(`Fichier en trop, hors catalogue : ${f}`);

const below = rows.filter((r) => r.height && r.height < 1080);
const total = rows.reduce((s, r) => s + (r.size ?? 0), 0);
const md = [
  `# Vérification des vidéos locales`,
  ``,
  `${new Date().toISOString()}${deep ? " (décodage complet)" : ""}`,
  ``,
  `- Openings au catalogue : ${catalog.themes.length}`,
  `- Fichiers présents et lisibles : ${rows.filter((r) => r.status === "ok").length}`,
  `- En 1080p : ${rows.filter((r) => r.height >= 1080).length}, en dessous : ${below.length}`,
  `- Taille totale : ${(total / 1e9).toFixed(2)} Go`,
  `- Problèmes : ${problems.length}`,
  ...(reports ? [`- Signalements : ${reports.lines.length}`] : []),
  ``,
  ...(problems.length ? ["## Problèmes", "", ...problems.map((p) => `- ${p}`), ""] : []),
  ...(reports?.lines.length ? ["## Signalements", "", ...reports.lines, ""] : []),
  `## Sous 1080p`,
  "",
  ...below.map((r) => `- ${r.id} : ${r.height}p`),
  "",
  `## Détail`,
  "",
  "| id | état | hauteur | durée | Mo | notes |",
  "|---|---|---|---|---|---|",
  ...rows.map(
    (r) =>
      `| ${r.id} | ${r.status} | ${r.height ?? ""} | ${r.duration ? r.duration.toFixed(1) : ""} | ${r.size ? (r.size / 1e6).toFixed(1) : ""} | ${r.notes.join(", ")} |`,
  ),
].join("\n");
await writeFile(`${MEDIA_DIR}/verify-report.md`, md);
console.log(md.split("## Détail")[0]);
process.exitCode = problems.length ? 1 : 0;
