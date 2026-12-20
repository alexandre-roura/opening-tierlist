import { access, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { BuildError, buildWave, type Sources } from "./build.ts";
import { loadConfig } from "./curation.ts";
import { Http } from "./http.ts";
import { MergeError } from "./merge.ts";
import type { Catalog } from "./model.ts";
import { renderReport } from "./report.ts";
import * as anilist from "./sources/anilist.ts";
import * as animethemes from "./sources/animethemes.ts";
import * as mal from "./sources/mal.ts";
import { detectMode, isEmbeddable, YoutubeSearch } from "./sources/youtube.ts";
import { makeThumbs, probeDuration } from "./thumbs.ts";

const PIPELINE = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = resolve(PIPELINE, "..");
const CATALOG_DIR = join(ROOT, "catalog");

/** Durée de vie du cache HTTP par source : la liste MAL bouge souvent, le reste peu. */
const HOUR = 3_600_000;
const CACHE_MAX_AGE = {
  mal: HOUR,
  jikan: 7 * 24 * HOUR,
  "mal-api": 7 * 24 * HOUR,
  anilist: 7 * 24 * HOUR,
  "animethemes-gql": 7 * 24 * HOUR,
  animethemes: 7 * 24 * HOUR,
};

/** Écrit un fichier d'un coup (temporaire puis renommage). */
async function writeAtomic(path: string, text: string): Promise<void> {
  const tmp = `${path}.${process.pid}.tmp`;
  await writeFile(tmp, text);
  await rename(tmp, path);
}

async function main() {
  const { values } = parseArgs({
    options: {
      wave: { type: "string" },
      size: { type: "string", default: "200" },
      pool: { type: "string", default: "600" },
      "theme-pool": { type: "string", default: "3500" },
      shortlist: { type: "string", default: "3" },
      "no-youtube": { type: "boolean", default: false },
      "no-thumbs": { type: "boolean", default: false },
      refresh: { type: "boolean", default: false },
      "refresh-only": { type: "string" },
      "allow-degraded": { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      "reset-wave": { type: "boolean", default: false },
      curation: { type: "string" },
      "thumbs-from": { type: "string" },
    },
  });
  const wave = Number(values.wave);
  if (!Number.isInteger(wave) || wave < 1) throw new BuildError("--wave <n> est obligatoire (entier ≥ 1)");

  const { curation, seen } = await loadConfig(PIPELINE, values.curation);
  const cacheDir = join(PIPELINE, ".cache");
  const refreshOnly = values["refresh-only"]
    ?.split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const http = new Http({
    cacheDir,
    refresh: values.refresh || (refreshOnly ?? false),
    maxAge: CACHE_MAX_AGE,
  });
  const ytMode = await detectMode(values["no-youtube"]);
  const yt = new YoutubeSearch(http, ytMode, cacheDir, values.refresh || !!refreshOnly?.includes("youtube"));
  const dry = values["dry-run"];
  const withThumbs = !values["no-thumbs"] && !dry;

  const src: Sources = {
    // L'API GraphQL d'AnimeThemes reste en ligne quand l'API REST tombe (constaté le 2026-12-13).
    pingAnimeThemes: () => animethemes.pingGraphql(new Http({ cacheDir, refresh: true })),
    popularAnime: (n) => anilist.popularAnime(http, n),
    popularOpeningAnime: () => animethemes.popularOpeningAnime(http, Number(values["theme-pool"])),
    animeByMalIds: (ids) => anilist.animeByMalIds(http, ids),
    animeByIds: (ids) => anilist.animeByIds(http, ids),
    themesByAnilistIds: (ids) => animethemes.themesByAnilistIdsGraphql(http, ids),
    malList: (user) => mal.userList(http, user),
    // Membres MAL : API officielle si MAL_CLIENT_ID est fourni, sinon Jikan (non officiel).
    malTopMembers: async (n) => {
      const clientId = process.env.MAL_CLIENT_ID;
      if (clientId) {
        try {
          return await mal.topMembersOfficial(http, n, clientId);
        } catch (err) {
          console.warn(`  API MAL officielle indisponible (${(err as Error).message}), essai Jikan`);
        }
      }
      return mal.topMembers(http, n);
    },
    youtube: ytMode === "off" ? undefined : (q) => yt.search(q),
    embeddable: ytMode === "off" ? undefined : (id) => isEmbeddable(http, id),
    duration: dry ? undefined : (url) => probeDuration(url),
    thumbs: withThumbs
      ? (jobs) =>
          makeThumbs(jobs, join(CATALOG_DIR, "thumbs"), {
            onProgress: (n) => {
              if (n % 25 === 0) console.log(`  vignettes ${n}/${jobs.length}`);
            },
          })
      : undefined,
    // --thumbs-from <dossier média> : vignettes tirées des vidéos du miroir (<dossier>/<id>.webm) quand elles y sont.
    localVideo: values["thumbs-from"]
      ? async (id) => {
          const file = join(values["thumbs-from"] as string, `${id}.webm`);
          return access(file).then(
            () => file,
            () => undefined,
          );
        }
      : undefined,
    log: (m) => console.log(m),
  };

  const published = JSON.parse(await readFile(join(CATALOG_DIR, "catalog.json"), "utf8")) as Catalog;
  // --reset-wave : refait la vague de zéro et supprime les suivantes (seulement tant qu'elle n'est pas jouée) ; ses ids ne sont plus forcés.
  if (values["reset-wave"]) {
    if (curation.frozenWaves.includes(wave))
      throw new BuildError(
        `la vague ${wave} est figée (frozenWaves dans curation.yaml) : --reset-wave refusé`,
      );
    const n = published.themes.filter((t) => t.wave >= wave).length;
    console.log(`--reset-wave : les ${n} ids publiés depuis la vague ${wave} ne sont plus gardés.`);
  }
  const previous = values["reset-wave"]
    ? { ...published, themes: published.themes.filter((t) => t.wave < wave) }
    : published;
  const generatedAt = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const res = await buildWave(previous, curation, seen, src, {
    wave,
    size: Number(values.size),
    pool: Number(values.pool),
    shortlistFactor: Number(values.shortlist),
    generatedAt,
    allowDegraded: values["allow-degraded"],
    ...(values["reset-wave"] ? { incumbents: new Set(published.themes.map((t) => t.id)) } : {}),
  });
  const report = renderReport({
    wave,
    generatedAt,
    sources: { ...res.sources, "YouTube (mode)": ytMode },
    candidates: res.candidates,
    themes: res.catalog.themes,
    diff: res.diff,
    capped: res.capped,
    thumbFallbacks: res.thumbFallbacks,
    players: seen.players.map((p) => p.name),
    seenTotals: res.seenTotals,
    seenFranchise: res.seenForSelection,
  });

  await mkdir(cacheDir, { recursive: true });
  await writeFile(join(cacheDir, `wave-${wave}-audit.json`), JSON.stringify(res.audit, null, 1));
  if (dry) {
    const out = join(cacheDir, `wave-${wave}-dry-run.md`);
    await mkdir(cacheDir, { recursive: true });
    await writeFile(out, report);
    console.log(`Essai à blanc : rapport dans ${out}, catalogue inchangé.`);
    return;
  }
  await mkdir(join(CATALOG_DIR, "reports"), { recursive: true });
  await writeAtomic(join(CATALOG_DIR, "catalog.json"), `${JSON.stringify(res.catalog, null, 2)}\n`);
  await writeFile(join(CATALOG_DIR, "reports", `wave-${wave}.md`), report);
  const w = res.catalog.themes.filter((t) => t.wave === wave).length;
  console.log(`catalog.json écrit : ${res.catalog.themes.length} openings, dont ${w} en vague ${wave}.`);
  console.log(`Rapport : catalog/reports/wave-${wave}.md (à relire avant de commiter).`);
}

main().catch((err) => {
  if (err instanceof BuildError || err instanceof MergeError) {
    console.error(`Erreur : ${err.message}`);
  } else {
    console.error(err);
  }
  process.exit(1);
});
