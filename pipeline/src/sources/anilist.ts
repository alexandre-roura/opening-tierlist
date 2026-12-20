import { type Http, RateLimiter } from "../http.ts";
import type { AnimeInfo } from "../model.ts";

const URL = "https://graphql.anilist.co";
const limiter = new RateLimiter(25);

const FIELDS = `id idMal title { romaji english } popularity seasonYear startDate { year } format
  coverImage { large }
  relations { edges { relationType node { id type } } }`;

type Media = {
  id: number;
  idMal: number | null;
  title: { romaji: string; english: string | null };
  popularity: number;
  seasonYear: number | null;
  startDate: { year: number | null } | null;
  format: string | null;
  coverImage: { large: string };
  relations: { edges: Array<{ relationType: string; node: { id: number; type: string } }> };
};

type PageResult = { data: { Page: { pageInfo: { hasNextPage: boolean }; media: Media[] } } };

export function toAnimeInfo(m: Media): AnimeInfo {
  return {
    anilistId: m.id,
    malId: m.idMal ?? undefined,
    titleRomaji: m.title.romaji,
    titleEnglish: m.title.english ?? undefined,
    popularity: m.popularity,
    year: m.seasonYear ?? m.startDate?.year ?? undefined,
    format: m.format ?? undefined,
    cover: m.coverImage.large,
    relations: m.relations.edges
      .filter((e) => e.node.type === "ANIME")
      .map((e) => ({ type: e.relationType, anilistId: e.node.id })),
  };
}

async function page(http: Http, query: string, variables: Record<string, unknown>): Promise<PageResult> {
  return http.json<PageResult>("anilist", URL, limiter, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
}

/** Les `count` animes les plus populaires d'AniList (séries TV, courtes, ONA, OVA). */
export async function popularAnime(http: Http, count: number): Promise<AnimeInfo[]> {
  const query = `query ($page: Int) { Page(page: $page, perPage: 50) { pageInfo { hasNextPage }
    media(type: ANIME, isAdult: false, sort: POPULARITY_DESC, format_in: [TV, TV_SHORT, ONA, OVA]) { ${FIELDS} } } }`;
  const out: AnimeInfo[] = [];
  for (let p = 1; out.length < count; p++) {
    const res = await page(http, query, { page: p });
    out.push(...res.data.Page.media.map(toAnimeInfo));
    // Page vide malgré hasNextPage : on s'arrête plutôt que de boucler sans fin.
    if (!res.data.Page.pageInfo.hasNextPage || res.data.Page.media.length === 0) break;
  }
  return out.slice(0, count);
}

/** Animes AniList à partir d'ids MyAnimeList (par paquets de 50). */
export async function animeByMalIds(http: Http, malIds: number[]): Promise<AnimeInfo[]> {
  const query = `query ($ids: [Int], $page: Int) { Page(page: $page, perPage: 50) { pageInfo { hasNextPage }
    media(type: ANIME, isAdult: false, idMal_in: $ids) { ${FIELDS} } } }`;
  return byIds(
    http,
    query,
    [...new Set(malIds)].sort((a, b) => a - b),
  );
}

/** Animes AniList à partir de leurs ids. */
export async function animeByIds(http: Http, ids: number[]): Promise<AnimeInfo[]> {
  const query = `query ($ids: [Int], $page: Int) { Page(page: $page, perPage: 50) { pageInfo { hasNextPage }
    media(type: ANIME, isAdult: false, id_in: $ids) { ${FIELDS} } } }`;
  return byIds(
    http,
    query,
    [...new Set(ids)].sort((a, b) => a - b),
  );
}

async function byIds(http: Http, query: string, ids: number[]): Promise<AnimeInfo[]> {
  const out: AnimeInfo[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const res = await page(http, query, { ids: ids.slice(i, i + 50), page: 1 });
    out.push(...res.data.Page.media.map(toAnimeInfo));
  }
  return out;
}
