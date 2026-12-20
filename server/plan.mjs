// Choisit, pour chaque opening du catalogue, le fichier AnimeThemes à garder en local (1080p de préférence).
// Écrit <MEDIA_DIR>/plan.json. Usage : node server/plan.mjs
import { mkdir, stat } from "node:fs/promises";
import { CATALOG, MEDIA_DIR, UA } from "./config.mjs";
import { readJson, writeJson } from "./io.mjs";
import { candidatesFor, compareRank, manualPlan, rank, safeVideoLink } from "./lib.mjs";

const GRAPHQL = "https://graphql.animethemes.moe/";
const QUERY = `query ($ids: [Int!]) { findAnimeByExternalSite(site: ANILIST, id: $ids) {
  resources { nodes { site externalId } }
  animethemes { type sequence animethemeentries { version nsfw videos { nodes { basename link resolution nc source lyrics subbed uncen overlap tags } } } } } }`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function gql(ids) {
  for (let i = 0; i < 6; i++) {
    try {
      const res = await fetch(GRAPHQL, {
        method: "POST",
        headers: { "content-type": "application/json", "user-agent": UA },
        body: JSON.stringify({ query: QUERY, variables: { ids } }),
      });
      const j = await res.json();
      if (j.data?.findAnimeByExternalSite) return j.data.findAnimeByExternalSite;
      throw new Error(JSON.stringify(j.errors ?? res.status));
    } catch (e) {
      console.warn(`GraphQL, essai ${i + 1} : ${e.message}`);
      await sleep(3000 * (i + 1));
    }
  }
  throw new Error("GraphQL injoignable");
}

const basename = (url) => url.split("/").pop();

const catalog = await readJson(CATALOG);
const ids = [...new Set(catalog.themes.map((t) => t.anime.anilistId))];
const animes = [];
for (let i = 0; i < ids.length; i += 25) {
  animes.push(...(await gql(ids.slice(i, i + 25))));
  await sleep(1500);
}

// Un opening déjà téléchargé garde son fichier : AnimeThemes ne renvoie pas toujours la même liste
// (le 2026-12-14, MobPsycho100-OP1-BD1080 avait disparu de la réponse), et une vague jouée ne doit pas changer.
const previousPlan = new Map((await readJson(`${MEDIA_DIR}/plan.json`, [])).map((p) => [p.id, p]));
const downloaded = await readJson(`${MEDIA_DIR}/sources.json`, {});
const present = async (file) => (await stat(`${MEDIA_DIR}/${file}`).catch(() => null))?.size > 0;

const plan = [];
for (const t of catalog.themes) {
  const prev = previousPlan.get(t.id);
  if (prev?.source && downloaded[t.id] === prev.source && (await present(prev.file))) {
    plan.push(prev);
    continue;
  }
  const manual = manualPlan(t);
  if (manual) {
    plan.push(manual);
    continue;
  }
  const base = basename(t.video.url);
  const alternates = new Set((t.video.alternates ?? []).map(basename));
  // Seulement l'entrée (version) du fichier du catalogue : une autre version (autre montage) ne sert qu'en repli.
  const entries = animes.flatMap((a) =>
    a.animethemes.flatMap((th) => th.animethemeentries.map((e) => ({ videos: e.videos.nodes }))),
  );
  const candidates = candidatesFor(entries, base, alternates);
  if (candidates.length === 0) {
    plan.push({ id: t.id, error: "aucun fichier AnimeThemes trouvé", catalogUrl: t.video.url });
    continue;
  }
  candidates.sort((a, b) => compareRank(rank(a, base), rank(b, base)));
  const best = candidates[0];
  const source = safeVideoLink(best.link, best.basename);
  if (!source) {
    plan.push({ id: t.id, error: `lien hors de v.animethemes.moe : ${best.link}`, catalogUrl: t.video.url });
    continue;
  }
  plan.push({
    id: t.id,
    file: `${t.id}.webm`,
    source,
    resolution: best.resolution,
    catalogUrl: t.video.url,
    choices: candidates.map((v) => `${v.basename} (${v.resolution}p${v.nc ? ", NC" : ""})`),
  });
}

await mkdir(MEDIA_DIR, { recursive: true });
await writeJson(`${MEDIA_DIR}/plan.json`, plan);
const by = {};
for (const p of plan) {
  const k = p.youtube ? "YouTube (à la main)" : (p.resolution ?? "erreur");
  by[k] = (by[k] ?? 0) + 1;
}
console.log(`${plan.length} openings, par résolution :`, by);
for (const p of plan.filter((p) => !p.youtube && (p.error || p.resolution !== 1080)))
  console.log(`- ${p.id} : ${p.error ?? `${p.resolution}p seulement`}`);
const dup = plan.filter((p, i) => p.source && plan.findIndex((q) => q.source === p.source) !== i);
if (dup.length) console.log("Sources en double :", dup.map((d) => d.id));
