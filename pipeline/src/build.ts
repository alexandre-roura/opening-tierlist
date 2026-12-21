import { annotateThemes, catalogFranchiseSeen, unknownClassics } from "./classics.ts";
import type { Curation, Seen } from "./curation.ts";
import { groupFranchises, missingRelatives } from "./franchise.ts";
import { resolveHighlight } from "./highlight.ts";
import { type MergeDiff, mergeCatalog } from "./merge.ts";
import type { AnimeInfo, Candidate, Catalog, RawTheme, Theme } from "./model.ts";
import { computeScores } from "./score.ts";
import {
  franchiseCap,
  isLocalizedVariant,
  isUnseenSeason,
  orderFranchiseByViews,
  selectThemes,
  songKey,
  withWholeFranchises,
} from "./select.ts";
import type { MalListEntry } from "./sources/mal.ts";
import { SEEN_STATUSES } from "./sources/mal.ts";
import {
  matchingHits,
  mergeHits,
  pickEmbeddable,
  searchQueries,
  type YoutubeHit,
} from "./sources/youtube.ts";
import type { ThumbJob, ThumbResult } from "./thumbs.ts";

/** Tout ce qui touche au réseau ou au disque, injecté pour pouvoir tester l'enchaînement. */
export type Sources = {
  pingAnimeThemes: () => Promise<void>;
  popularAnime: (count: number) => Promise<AnimeInfo[]>;
  /** Animes des openings les plus connus (ids AniList), même hors des plus populaires d'AniList. */
  popularOpeningAnime?: () => Promise<number[]>;
  animeByMalIds: (ids: number[]) => Promise<AnimeInfo[]>;
  animeByIds: (ids: number[]) => Promise<AnimeInfo[]>;
  themesByAnilistIds: (ids: number[]) => Promise<RawTheme[]>;
  malList: (user: string) => Promise<MalListEntry[]>;
  malTopMembers: (count: number) => Promise<Map<number, number>>;
  youtube?: (query: string) => Promise<YoutubeHit[]>;
  /** L'auteur de la vidéo YouTube autorise-t-il l'intégration ? */
  embeddable?: (id: string) => Promise<boolean>;
  duration?: (url: string) => Promise<number | undefined>;
  thumbs?: (jobs: ThumbJob[]) => Promise<ThumbResult[]>;
  /** Vidéo du miroir local d'un opening (`--thumbs-from`), pour en tirer la vignette. */
  localVideo?: (id: string) => Promise<string | undefined>;
  log: (msg: string) => void;
};

export type BuildOptions = {
  wave: number;
  size: number;
  pool: number;
  /** Nombre d'openings candidats pour lesquels on cherche les vues YouTube (présélection). */
  shortlistFactor: number;
  generatedAt: string;
  /** Construire quand même si une source principale manque (liste MAL, vues YouTube). Faux par défaut. */
  allowDegraded?: boolean;
  /** Openings de la liste qu'on refait (`--reset-wave`) : à score presque égal, ils restent. */
  incumbents?: Set<string>;
};

/** Part maximale de recherches YouTube en échec avant d'arrêter la construction (hors --allow-degraded). */
export const MAX_YOUTUBE_FAILURES = 0.2;

export type BuildResult = {
  catalog: Catalog;
  diff: MergeDiff;
  candidates: number;
  capped: Map<string, { kept: number; total: number }>;
  thumbFallbacks: string[];
  sources: Record<string, string>;
  /** Animes et franchises distincts vus par chaque joueur (parmi les animes connus d'AniList). */
  seenTotals: Record<string, { animes: number; franchises: number }>;
  /** Openings retenus vus au sens de la sélection (franchise vue si seenByFranchise). */
  seenForSelection: number;
  /** Openings comparés (avec vues et score), pour auditer la sélection franchise par franchise. */
  audit: Array<{
    id: string;
    franchise: string;
    song: string;
    views?: number;
    score: number;
    picked: boolean;
    /** Joueurs qui connaissent la franchise (ou l'anime, selon seenByFranchise). */
    seenBy: string[];
    /** Joueurs qui ont vu exactement cet anime. */
    seasonSeenBy: string[];
    /** Saison que personne n'a vue dans une franchise vue. */
    unseenSeason?: true;
  }>;
};

export class BuildError extends Error {}

/** Formats gardés pour les saisons reliées (pas de films ni de clips musicaux). */
const SERIES = new Set(["TV", "TV_SHORT", "ONA"]);

async function attempt<T>(
  label: string,
  fn: () => Promise<T>,
  log: (m: string) => void,
): Promise<T | undefined> {
  try {
    return await fn();
  } catch (err) {
    log(`  ${label} indisponible : ${(err as Error).message}`);
    return undefined;
  }
}

export async function buildWave(
  previous: Catalog,
  curation: Curation,
  seen: Seen,
  src: Sources,
  opts: BuildOptions,
): Promise<BuildResult> {
  const sources: Record<string, string> = {};
  /** Sources principales tombées : la vague serait figée sur des données partielles. */
  const degraded: string[] = [];
  const { log } = src;

  log("AnimeThemes : vérification");
  try {
    await src.pingAnimeThemes();
  } catch (err) {
    throw new BuildError(`AnimeThemes ne répond pas (${(err as Error).message}). Rien n'a été écrit.`);
  }
  sources.AnimeThemes = "ok";

  // 1. Listes « vu » des joueurs.
  const seenMal = new Map<string, Set<number>>();
  const listMembers = new Map<number, number>();
  for (const p of seen.players) {
    const ids = new Set(p.malIds);
    if (p.mal) {
      log(`MAL : liste de ${p.mal}`);
      const list = await attempt(`liste MAL de ${p.mal}`, () => src.malList(p.mal as string), log);
      if (list) {
        for (const e of list) {
          if (e.members) listMembers.set(e.malId, e.members);
          if (SEEN_STATUSES.has(e.status)) ids.add(e.malId);
        }
        sources[`Liste MAL ${p.mal}`] = `ok (${list.length} entrées, ${ids.size} vus)`;
      } else {
        sources[`Liste MAL ${p.mal}`] = "indisponible";
        degraded.push(`liste MAL de ${p.mal} indisponible (les animes vus seraient faux)`);
      }
    }
    seenMal.set(p.name, ids);
  }

  // 2. Animes : populaires + vus + ceux déjà publiés dans la vague.
  log(`AniList : ${opts.pool} animes populaires`);
  const animes = new Map<number, AnimeInfo>();
  for (const a of await src.popularAnime(opts.pool)) animes.set(a.anilistId, a);
  const allSeenMal = [...new Set([...seenMal.values()].flatMap((s) => [...s]))];
  log(`AniList : ${allSeenMal.length} animes vus`);
  for (const a of await src.animeByMalIds(allSeenMal)) animes.set(a.anilistId, a);
  // Les vieux classiques (Sailor Moon, Slam Dunk) ne sont pas dans le top AniList : on part aussi des openings.
  const wellKnown = (await src.popularOpeningAnime?.()) ?? [];
  if (wellKnown.length) log(`AnimeThemes : ${wellKnown.length} animes aux openings les plus connus`);
  const extraIds = [
    ...seen.players.flatMap((p) => p.anilist),
    // Vague en cours et vagues précédentes (ces dernières pour compter leurs OP dans les plafonds de franchise).
    ...previous.themes.filter((t) => t.wave <= opts.wave).map((t) => t.anime.anilistId),
    ...curation.manual.map((m) => m.anilistId),
    ...wellKnown,
  ].filter((id, i, all) => !animes.has(id) && all.indexOf(id) === i);
  if (extraIds.length) for (const a of await src.animeByIds(extraIds)) animes.set(a.anilistId, a);
  // Toutes les saisons des franchises connues (ex. Gintama', Gintama': Enchousen), même hors du top AniList.
  for (let round = 0; round < 4; round++) {
    const missing = missingRelatives([...animes.values()]);
    if (!missing.length) break;
    log(`AniList : ${missing.length} saisons reliées`);
    for (const a of await src.animeByIds(missing)) {
      if (a.format && !SERIES.has(a.format)) continue;
      animes.set(a.anilistId, a);
    }
  }
  sources.AniList = `ok (${animes.size} animes)`;

  const seenBy = (a: AnimeInfo): string[] =>
    seen.players
      .filter(
        (p) =>
          p.anilist.includes(a.anilistId) || (a.malId !== undefined && seenMal.get(p.name)?.has(a.malId)),
      )
      .map((p) => p.name);

  // 3. Membres MAL.
  log("Jikan : membres MAL");
  const members = await attempt("Jikan (membres MAL)", () => src.malTopMembers(opts.pool), log);
  sources["MyAnimeList (membres)"] = members
    ? `ok (${members.size} animes)`
    : `repli sur la liste MAL (${listMembers.size} animes)`;
  const malMembers = (a: AnimeInfo) =>
    a.malId === undefined ? undefined : (members?.get(a.malId) ?? listMembers.get(a.malId));

  // 4. Openings AnimeThemes.
  log(`AnimeThemes : openings de ${animes.size} animes`);
  const raw = [
    ...(await src.themesByAnilistIds([...animes.keys()])),
    ...curation.manual.map(
      (m): RawTheme => ({
        id: m.id,
        anilistId: m.anilistId,
        animeName: m.title,
        sequence: m.sequence,
        songTitle: m.song,
        artists: m.artists,
        year: m.year,
        youtube: m.youtube,
        hasNc: false,
        maxResolution: 0,
      }),
    ),
  ];
  const manualIds = new Set(curation.manual.map((m) => m.id));
  const earlierIds = new Set(previous.themes.filter((t) => t.wave < opts.wave).map((t) => t.id));
  // Les versions doublées (OnePiece-OP1-EN) doublonnent l'opening original.
  const fresh = raw.filter(
    (t) =>
      !earlierIds.has(t.id) && animes.has(t.anilistId) && (manualIds.has(t.id) || !isLocalizedVariant(t.id)),
  );

  const franchiseOf = groupFranchises([...animes.values()], curation.franchises);
  // Option : qui a vu une saison d'une franchise compte comme l'ayant vue, pour la part vu / non vu.
  const seenFranchises = new Map<string, Set<string>>();
  if (curation.seenByFranchise)
    for (const a of animes.values())
      for (const name of seenBy(a)) {
        const f = franchiseOf.get(a.anilistId);
        if (f) seenFranchises.set(name, (seenFranchises.get(name) ?? new Set()).add(f));
      }
  const seenForSelection = (a: AnimeInfo): string[] => {
    const f = franchiseOf.get(a.anilistId);
    return seen.players
      .map((p) => p.name)
      .filter((n) => seenBy(a).includes(n) || (f !== undefined && seenFranchises.get(n)?.has(f)));
  };
  const candidates: Candidate[] = fresh.map((theme) => {
    const anime = animes.get(theme.anilistId) as AnimeInfo;
    return {
      theme,
      anime,
      franchise: franchiseOf.get(anime.anilistId) ?? `anilist-${anime.anilistId}`,
      seenBy: seenForSelection(anime),
      seasonSeenBy: seenBy(anime),
      raw: { anilistPopularity: anime.popularity, malMembers: malMembers(anime) },
      score: 0,
    };
  });
  log(`${candidates.length} openings candidats`);

  // Plafonds cumulés : les OP des vagues précédentes comptent dans le plafond de leur franchise.
  const retired = new Set(curation.retire);
  const earlierThemes = previous.themes.filter((t) => t.wave < opts.wave && !retired.has(t.id));
  const published: Record<string, number> = {};
  const publishedSongs = new Set<string>();
  for (const t of earlierThemes) {
    const f = franchiseOf.get(t.anime.anilistId) ?? t.anime.franchise;
    published[f] = (published[f] ?? 0) + 1;
    publishedSongs.add(songKey(f, t.song.title));
  }
  const cumulativeSize = earlierThemes.length + opts.size;

  // 5. Ids publiés de cette vague : toujours repris.
  const prevIds = previous.themes
    .filter((t) => t.wave === opts.wave && !retired.has(t.id) && !(t.id in curation.aliases))
    .map((t) => t.id);
  const force = [...new Set([...curation.force, ...manualIds, ...prevIds])];
  // Un id retiré ne revient jamais par la sélection.
  const exclude = [...curation.exclude, ...curation.retire];

  // 6. Présélection sans YouTube, puis vues YouTube pour la présélection seulement.
  let pool = candidates;
  if (src.youtube) {
    const pre = computeScores(candidates, curation.weights);
    candidates.forEach((c, i) => {
      c.score = pre[i] as number;
    });
    const franchiseTotals = new Map<string, number>();
    for (const c of candidates) franchiseTotals.set(c.franchise, (franchiseTotals.get(c.franchise) ?? 0) + 1);
    const preShortlist = selectThemes(candidates, {
      size: opts.size * opts.shortlistFactor,
      seenShare: curation.seenShare,
      force,
      exclude,
      // Présélection large : deux fois les places restantes de chaque franchise.
      caps: Object.fromEntries(
        [...franchiseTotals].map(([f, n]) => {
          const pub = published[f] ?? 0;
          return [f, pub + 2 * (franchiseCap(curation.caps[f], n, pub, cumulativeSize) - pub)];
        }),
      ),
      published,
      publishedSongs,
    }).picked;
    // Tous les OP des franchises présélectionnées : chaque saison a sa chance (ex. Gintama', Gintama°).
    const shortlist = withWholeFranchises(preShortlist, candidates);
    log(
      `YouTube : vues de ${shortlist.length} openings (${preShortlist.length} présélectionnés + leurs franchises)`,
    );
    let found = 0;
    let done = 0;
    let failed = 0;
    const queue = [...shortlist];
    // 3 recherches en parallèle : yt-dlp met plusieurs secondes par requête.
    await Promise.all(
      Array.from({ length: 3 }, async () => {
        for (let c = queue.shift(); c; c = queue.shift()) {
          const cand = c;
          const queries = searchQueries(
            cand.anime.titleEnglish ?? cand.theme.animeName,
            cand.theme.sequence,
            cand.theme.songTitle,
            cand.theme.artists[0],
          );
          // Version anime et clip de l'artiste : on garde le plus vu des deux.
          const lists: YoutubeHit[][] = [];
          for (const q of queries) {
            const r = await attempt(
              `YouTube (${cand.theme.id})`,
              () => (src.youtube as Sources["youtube"] & {})(q),
              log,
            );
            if (r) lists.push(r);
          }
          if (!lists.length) failed++;
          const hits = lists.length ? mergeHits(lists) : undefined;
          const matches = hits
            ? matchingHits(
                hits,
                cand.theme.songTitle,
                cand.anime.titleEnglish ?? cand.theme.animeName,
                cand.theme.sequence,
                cand.theme.artists,
              )
            : [];
          const views = matches[0]?.views;
          if (matches.length) cand.youtubeMatches = matches;
          if (views !== undefined) {
            cand.raw.youtubeViews = views;
            found++;
          }
          if (++done % 50 === 0) log(`  ${done}/${shortlist.length}`);
        }
      }),
    );
    sources.YouTube = `ok (${found}/${shortlist.length} openings avec des vues, ${failed} recherches en échec)`;
    if (shortlist.length && failed / shortlist.length > MAX_YOUTUBE_FAILURES)
      degraded.push(
        `recherche YouTube en échec pour ${failed}/${shortlist.length} openings (vues manquantes)`,
      );
    pool = shortlist;
  } else {
    sources.YouTube = "désactivé (ni YOUTUBE_API_KEY ni yt-dlp, ou --no-youtube)";
  }

  if (degraded.length) {
    const msg = `Source principale en panne : ${degraded.join(" ; ")}.`;
    if (!opts.allowDegraded)
      throw new BuildError(
        `${msg} Rien n'a été écrit. Relancer plus tard, ou --allow-degraded pour construire quand même.`,
      );
    log(`  ${msg} Construction quand même (--allow-degraded).`);
    sources.Attention = `construit en mode dégradé : ${degraded.join(" ; ")}`;
  }

  // 7. Score final et sélection.
  const scores = computeScores(pool, curation.weights);
  pool.forEach((c, i) => {
    c.score = scores[i] as number;
  });
  orderFranchiseByViews(pool);
  const { picked, capped } = selectThemes(pool, {
    size: opts.size,
    seenShare: curation.seenShare,
    force,
    exclude,
    caps: curation.caps,
    published,
    cumulativeSize,
    publishedSongs,
    minSeenBy: curation.minSeenBy,
    unseenSeasonMinViews: curation.unseenSeasonMinViews,
    incumbents: opts.incumbents,
  });
  const missingForced = force.filter((id) => !earlierIds.has(id) && !picked.some((c) => c.theme.id === id));
  if (missingForced.length) log(`  forcés introuvables chez AnimeThemes : ${missingForced.join(", ")}`);
  log(`${picked.length} openings retenus`);

  // 8. Durée, moment fort, vignettes.
  const durations = new Map<string, number | undefined>(curation.manual.map((m) => [m.id, m.duration]));
  if (src.duration) {
    log("ffprobe : durées");
    const queue = [...picked];
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        for (let c = queue.shift(); c; c = queue.shift()) {
          if (c.theme.videoUrl)
            durations.set(c.theme.id, await (src.duration as Sources["duration"] & {})(c.theme.videoUrl));
        }
      }),
    );
  }
  // Clip YouTube de secours (intégration autorisée), essayé avant la piste audio seule.
  const youtubeIds = new Map<string, string>(
    picked.flatMap((c) => (c.theme.youtube ? [[c.theme.id, c.theme.youtube] as const] : [])),
  );
  if (src.embeddable) {
    log("YouTube : vidéos intégrables");
    for (const c of picked) {
      if (c.theme.youtube || !c.youtubeMatches?.length) continue;
      const id = await attempt(
        `oEmbed (${c.theme.id})`,
        () => pickEmbeddable(c.youtubeMatches ?? [], src.embeddable as (id: string) => Promise<boolean>),
        log,
      );
      if (id) youtubeIds.set(c.theme.id, id);
    }
  }
  const highlights = new Map(
    picked.map((c) => [
      c.theme.id,
      resolveHighlight(curation.highlight[c.theme.id], durations.get(c.theme.id)),
    ]),
  );
  let thumbs = new Map<string, ThumbResult>();
  if (src.thumbs) {
    log("ffmpeg : vignettes");
    const jobs: ThumbJob[] = [];
    for (const c of picked) {
      const start = highlights.get(c.theme.id)?.start ?? 45;
      const localFile = await src.localVideo?.(c.theme.id);
      if (!localFile && !c.theme.videoUrl) continue;
      jobs.push({
        id: c.theme.id,
        videoUrl: c.theme.videoUrl ?? "",
        // Vidéo locale : fenêtre de 8 s depuis le moment fort ; à distance : une image 2 s après.
        at: localFile ? start : start + 2,
        fallback: c.anime.cover,
        ...(localFile ? { localFile } : {}),
      });
    }
    const results = await src.thumbs(jobs);
    thumbs = new Map(results.map((r) => [r.id, r]));
  }

  const built: Theme[] = picked.map((c) => {
    const duration = durations.get(c.theme.id);
    return {
      id: c.theme.id,
      kind: "OP",
      anime: {
        title: c.theme.animeName,
        anilistId: c.anime.anilistId,
        ...(c.anime.malId !== undefined ? { malId: c.anime.malId } : {}),
        franchise: c.franchise,
        cover: c.anime.cover,
      },
      song: { title: c.theme.songTitle, artists: c.theme.artists },
      sequence: c.theme.sequence,
      year: (manualIds.has(c.theme.id) ? c.theme.year : (c.anime.year ?? c.theme.year)) ?? 0,
      video: {
        ...(c.theme.videoUrl ? { url: c.theme.videoUrl } : {}),
        ...(c.theme.alternates?.length ? { alternates: c.theme.alternates } : {}),
        ...(youtubeIds.has(c.theme.id) ? { youtube: youtubeIds.get(c.theme.id) } : {}),
        ...(duration !== undefined ? { duration } : {}),
      },
      highlight: highlights.get(c.theme.id) as Theme["highlight"],
      thumb: thumbs.get(c.theme.id)?.thumb ?? c.anime.cover,
      popularity: {
        anilist: c.anime.popularity,
        ...(c.raw.youtubeViews !== undefined ? { youtubeViews: c.raw.youtubeViews } : {}),
        score: Math.round(c.score * 10_000) / 10_000,
      },
      wave: opts.wave,
      ...(seenBy(c.anime).length ? { seenBy: seenBy(c.anime) } : {}),
    };
  });

  const { catalog, diff } = mergeCatalog({
    previous,
    wave: opts.wave,
    built,
    retire: curation.retire,
    aliases: curation.aliases,
    generatedAt: opts.generatedAt,
    seenBy: (t) => {
      const a = animes.get(t.anime.anilistId);
      return a ? seenBy(a) : (t.seenBy ?? []);
    },
  });
  // Un seul barème pour tout le catalogue : les scores de vagues construites à part ne se comparent pas.
  const rawById = new Map(raw.map((t) => [t.id, t]));
  const finalScores = computeScores(
    catalog.themes.map((t) => {
      const a = animes.get(t.anime.anilistId);
      return {
        theme: rawById.get(t.id) ?? { sequence: t.sequence, hasNc: false, maxResolution: 0 },
        raw: {
          youtubeViews: t.popularity.youtubeViews,
          anilistPopularity: t.popularity.anilist,
          malMembers: a && malMembers(a),
        },
      };
    }),
    curation.weights,
  );
  catalog.themes = catalog.themes.map((t, i) => ({
    ...t,
    popularity: { ...t.popularity, score: Math.round((finalScores[i] as number) * 10_000) / 10_000 },
  }));
  // Qui a vu une saison de la franchise, et les classiques : l'option « Séries non vues » de l'app.
  const franchiseSeen = new Map<string, Set<string>>();
  for (const a of animes.values()) {
    const f = franchiseOf.get(a.anilistId);
    if (f) for (const name of seenBy(a)) franchiseSeen.set(f, (franchiseSeen.get(f) ?? new Set()).add(name));
  }
  const players = seen.players.map((p) => p.name);
  const fromCatalog = catalogFranchiseSeen(catalog.themes, players);
  catalog.themes = annotateThemes(catalog.themes, {
    franchiseSeenBy: (t) => {
      const known = new Set([...fromCatalog(t), ...(franchiseSeen.get(t.anime.franchise) ?? [])]);
      return players.filter((n) => known.has(n));
    },
    classics: curation.classics,
  });
  const strayClassics = unknownClassics(catalog.themes, curation.classics);
  if (strayClassics.length) log(`classics inconnus (curation.yaml) : ${strayClassics.join(", ")}`);
  const thumbFallbacks = src.thumbs ? [...thumbs.values()].filter((t) => t.fallback).map((t) => t.id) : [];
  const seenTotals: BuildResult["seenTotals"] = {};
  for (const p of seen.players) {
    const mine = [...animes.values()].filter((a) => seenBy(a).includes(p.name));
    seenTotals[p.name] = {
      animes: mine.length,
      franchises: new Set(mine.map((a) => franchiseOf.get(a.anilistId))).size,
    };
  }
  const pickedIds = new Set(picked.map((c) => c.theme.id));
  const audit = pool.map((c) => ({
    id: c.theme.id,
    franchise: c.franchise,
    song: c.theme.songTitle,
    ...(c.raw.youtubeViews !== undefined ? { views: c.raw.youtubeViews } : {}),
    score: Math.round(c.score * 10_000) / 10_000,
    picked: pickedIds.has(c.theme.id),
    seenBy: c.seenBy,
    seasonSeenBy: c.seasonSeenBy ?? [],
    ...(isUnseenSeason(c) ? { unseenSeason: true as const } : {}),
  }));
  return {
    catalog,
    diff,
    candidates: candidates.length,
    capped,
    thumbFallbacks,
    sources,
    seenTotals,
    seenForSelection: picked.filter((c) => c.seenBy.length > 0).length,
    audit,
  };
}
