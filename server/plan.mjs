// Choisit, pour chaque opening du catalogue, le fichier AnimeThemes à garder en local (1080p de préférence).
// Écrit <MEDIA_DIR>/plan.json. Usage : node server/plan.mjs
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { CATALOG, MEDIA_DIR, UA } from "./config.mjs";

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

/** Classement : 1080 d'abord, puis le fichier du catalogue, puis sans crédits (NC), puis sans paroles ni sous-titres. */
export function rank(v, catalogBase) {
  return [
    v.resolution ?? 0,
    v.basename === catalogBase ? 1 : 0,
    v.nc ? 1 : 0,
    v.overlap === "NONE" || v.overlap === "None" ? 1 : 0,
    v.lyrics || v.subbed ? 0 : 1,
  ];
}
const cmp = (a, b) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return b[i] - a[i];
  return 0;
};

const catalog = JSON.parse(await readFile(CATALOG, "utf8"));
const ids = [...new Set(catalog.themes.map((t) => t.anime.anilistId))];
const animes = [];
for (let i = 0; i < ids.length; i += 25) {
  animes.push(...(await gql(ids.slice(i, i + 25))));
  await sleep(1500);
}

const plan = [];
for (const t of catalog.themes) {
  const wanted = new Set([t.video.url, ...(t.video.alternates ?? [])].map(basename));
  // L'entrée (version) qui contient le fichier du catalogue, puis tout le thème si besoin.
  let candidates = [];
  for (const a of animes)
    for (const th of a.animethemes)
      for (const e of th.animethemeentries) {
        const vids = e.videos.nodes;
        if (vids.some((v) => wanted.has(v.basename))) candidates.push(...vids);
      }
  candidates = [...new Map(candidates.map((v) => [v.basename, v])).values()];
  if (candidates.length === 0) {
    plan.push({ id: t.id, error: "aucun fichier AnimeThemes trouvé", catalogUrl: t.video.url });
    continue;
  }
  const base = basename(t.video.url);
  candidates.sort((a, b) => cmp(rank(a, base), rank(b, base)));
  const best = candidates[0];
  plan.push({
    id: t.id,
    file: `${t.id}.webm`,
    source: best.link ?? `https://v.animethemes.moe/${best.basename}`,
    resolution: best.resolution,
    catalogUrl: t.video.url,
    choices: candidates.map((v) => `${v.basename} (${v.resolution}p${v.nc ? ", NC" : ""})`),
  });
}

await mkdir(MEDIA_DIR, { recursive: true });
await writeFile(`${MEDIA_DIR}/plan.json`, JSON.stringify(plan, null, 1));
const by = {};
for (const p of plan) by[p.resolution ?? "erreur"] = (by[p.resolution ?? "erreur"] ?? 0) + 1;
console.log(`${plan.length} openings, par résolution :`, by);
for (const p of plan.filter((p) => p.error || p.resolution !== 1080))
  console.log(`- ${p.id} : ${p.error ?? `${p.resolution}p seulement`}`);
const dup = plan.filter((p, i) => p.source && plan.findIndex((q) => q.source === p.source) !== i);
if (dup.length) console.log("Sources en double :", dup.map((d) => d.id));
