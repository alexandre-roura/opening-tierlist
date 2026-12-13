import { type Http, RateLimiter } from "../http.ts";
import type { RawTheme } from "../model.ts";

const API = "https://api.animethemes.moe";
const limiter = new RateLimiter(60);

export type AtVideo = {
  basename: string;
  link?: string;
  resolution: number | null;
  nc: boolean;
  overlap?: string;
  tags?: string;
};
export type AtEntry = { version: number | null; nsfw: boolean; videos: AtVideo[]; tracksCount?: number };
export type AtTheme = {
  type: string;
  sequence: number | null;
  slug: string;
  song: { title: string | null; artists?: Array<{ name: string }> } | null;
  animethemeentries: AtEntry[];
};
export type AtAnime = {
  name: string;
  slug: string;
  year: number | null;
  resources?: Array<{ site: string; external_id: number | null }>;
  animethemes?: AtTheme[];
};
type AtPage = { anime: AtAnime[]; links?: { next: string | null } };

/** Choisit la vidéo de référence d'un opening : version 1, sans tags (crédits), puis la meilleure résolution. */
export function pickVideo(entries: AtEntry[]): { entry: AtEntry; video: AtVideo } | undefined {
  const usable = entries
    .filter((e) => !e.nsfw && e.videos.length > 0)
    .sort((a, b) => (a.version ?? 1) - (b.version ?? 1));
  const entry = usable[0];
  if (!entry) return undefined;
  const videos = [...entry.videos].sort(
    (a, b) =>
      (a.tags ?? "").length - (b.tags ?? "").length ||
      Number(a.overlap !== undefined && a.overlap !== "None") -
        Number(b.overlap !== undefined && b.overlap !== "None") ||
      (b.resolution ?? 0) - (a.resolution ?? 0) ||
      a.basename.localeCompare(b.basename),
  );
  const video = videos[0];
  return video ? { entry, video } : undefined;
}

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const VIDEO_HOST = "https://v.animethemes.moe/";

/** Id stable : nom du fichier sans extension ni tags (`X-OP1-NCBD1080.webm` → `X-OP1`). */
export function stableId(video: Pick<AtVideo, "basename" | "tags">): string {
  const base = video.basename.replace(/\.webm$/, "");
  const tags = video.tags ?? "";
  return tags && base.endsWith(`-${tags}`) ? base.slice(0, -(tags.length + 1)) : base;
}

/**
 * Autres fichiers du même opening (autre résolution, sans crédits, autre version), du plus proche au plus lointain :
 * filets de secours quand la vidéo principale ne se charge pas.
 */
export function alternatesFor(entries: AtEntry[], main: string, max = 3): string[] {
  const ordered = entries
    .filter((e) => !e.nsfw)
    .sort((a, b) => (a.version ?? 1) - (b.version ?? 1))
    .flatMap((e) => [...e.videos].sort((a, b) => (b.resolution ?? 0) - (a.resolution ?? 0)))
    .map((v) => v.link ?? `https://v.animethemes.moe/${v.basename}`)
    .filter((u) => u !== main && u.startsWith(VIDEO_HOST));
  return [...new Set(ordered)].slice(0, max);
}

/** Openings d'un anime AnimeThemes, rattachés à son id AniList. */
export function toRawThemes(anime: AtAnime): RawTheme[] {
  const anilistId = anime.resources?.find((r) => r.site === "AniList")?.external_id;
  if (!anilistId) return [];
  const out: RawTheme[] = [];
  for (const t of anime.animethemes ?? []) {
    if (t.type !== "OP") continue;
    const picked = pickVideo(t.animethemeentries);
    if (!picked) continue;
    const { entry, video } = picked;
    const id = stableId(video);
    const videoUrl = video.link ?? `https://v.animethemes.moe/${video.basename}`;
    // L'id sert de nom de fichier (vignette) et l'URL est passée à ffmpeg : on refuse tout ce qui sort du format attendu.
    if (!SAFE_ID.test(id) || !videoUrl.startsWith(VIDEO_HOST)) continue;
    out.push({
      id,
      anilistId,
      animeName: anime.name,
      sequence: t.sequence ?? 1,
      songTitle: t.song?.title ?? "",
      artists: (t.song?.artists ?? []).map((a) => a.name),
      year: anime.year ?? undefined,
      videoUrl,
      alternates: alternatesFor(t.animethemeentries, videoUrl),
      hasNc: entry.videos.some((v) => v.nc),
      maxResolution: Math.max(0, ...entry.videos.map((v) => v.resolution ?? 0)),
      ...(entry.tracksCount !== undefined ? { playlists: entry.tracksCount } : {}),
    });
  }
  return out;
}

const GRAPHQL = "https://graphql.animethemes.moe/";

const GQL_QUERY = `query ($ids: [Int!]) { findAnimeByExternalSite(site: ANILIST, id: $ids) {
  year title { romaji } resources { nodes { site externalId } }
  animethemes { type sequence slug song { title { romaji } performances { artist { name { main } } } }
    animethemeentries { version nsfw tracksCount videos { nodes { basename link resolution nc overlap tags } } } } } }`;

type GqlAnime = {
  year: number | null;
  title: { romaji: string };
  resources: { nodes: Array<{ site: string; externalId: number | null }> };
  animethemes: Array<{
    type: string;
    sequence: number | null;
    slug: string;
    song: {
      title: { romaji: string | null } | null;
      performances: Array<{ artist: { name: { main: string } } | null }> | null;
    } | null;
    animethemeentries: Array<{
      version: number | null;
      nsfw: boolean;
      tracksCount: number | null;
      videos: { nodes: Array<Omit<AtVideo, "overlap"> & { overlap: string | null }> };
    }>;
  }>;
};
type GqlResult = {
  data?: { findAnimeByExternalSite: GqlAnime[] | null };
  errors?: Array<{ message: string }>;
};

const OVERLAP: Record<string, string> = { NONE: "None", TRANSITION: "Transition", OVER: "Over" };
const SITE: Record<string, string> = { ANILIST: "AniList", MAL: "MyAnimeList" };

/** Ramène une réponse GraphQL à la forme de l'API REST. */
export function fromGraphql(a: GqlAnime): AtAnime {
  return {
    name: a.title.romaji,
    slug: "",
    year: a.year,
    resources: a.resources.nodes.map((r) => ({ site: SITE[r.site] ?? r.site, external_id: r.externalId })),
    animethemes: a.animethemes.map((t) => ({
      type: t.type,
      sequence: t.sequence,
      slug: t.slug,
      song: t.song
        ? {
            title: t.song.title?.romaji ?? null,
            artists: (t.song.performances ?? []).flatMap((p) =>
              p.artist ? [{ name: p.artist.name.main }] : [],
            ),
          }
        : null,
      animethemeentries: t.animethemeentries.map((e) => ({
        version: e.version,
        nsfw: e.nsfw,
        ...(e.tracksCount !== null ? { tracksCount: e.tracksCount } : {}),
        videos: e.videos.nodes.map((v) => ({
          ...v,
          overlap: v.overlap ? (OVERLAP[v.overlap] ?? v.overlap) : undefined,
        })),
      })),
    })),
  };
}

/** Openings via l'API GraphQL d'AnimeThemes (paquets de 25 ids AniList). */
export async function themesByAnilistIdsGraphql(http: Http, ids: number[]): Promise<RawTheme[]> {
  const sorted = [...new Set(ids)].sort((a, b) => a - b);
  const out: RawTheme[] = [];
  for (let i = 0; i < sorted.length; i += 25) {
    const res = await http.json<GqlResult>("animethemes-gql", GRAPHQL, limiter, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: GQL_QUERY, variables: { ids: sorted.slice(i, i + 25) } }),
    });
    if (res.errors?.length || !res.data) {
      throw new Error(
        `GraphQL AnimeThemes : ${res.errors?.map((e) => e.message).join("; ") ?? "réponse vide"}`,
      );
    }
    for (const a of res.data.findAnimeByExternalSite ?? []) out.push(...toRawThemes(fromGraphql(a)));
  }
  return [...new Map(out.map((t) => [t.id, t])).values()];
}

/** Vérifie que l'API GraphQL répond. */
export async function pingGraphql(http: Http): Promise<void> {
  const res = await http.json<GqlResult>("animethemes-ping", GRAPHQL, limiter, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query: GQL_QUERY, variables: { ids: [16498], t: Date.now() } }),
  });
  if (!res.data?.findAnimeByExternalSite?.length) throw new Error("réponse GraphQL vide");
}

const INCLUDE = "animethemes.animethemeentries.videos,animethemes.song.artists,resources";

/** Openings AnimeThemes pour une liste d'ids AniList (paquets de 25, pagination suivie). */
export async function themesByAnilistIds(http: Http, ids: number[]): Promise<RawTheme[]> {
  const sorted = [...new Set(ids)].sort((a, b) => a - b);
  const out: RawTheme[] = [];
  for (let i = 0; i < sorted.length; i += 25) {
    const params = new URLSearchParams({
      "filter[has]": "resources",
      "filter[site]": "AniList",
      "filter[external_id]": sorted.slice(i, i + 25).join(","),
      include: INCLUDE,
      "page[size]": "50",
    });
    let url: string | null = `${API}/anime?${params}`;
    while (url) {
      const res: AtPage = await http.json<AtPage>("animethemes", url, limiter);
      for (const a of res.anime) out.push(...toRawThemes(a));
      url = res.links?.next ?? null;
    }
  }
  return [...new Map(out.map((t) => [t.id, t])).values()];
}

/** Vérifie que l'API répond, pour échouer tôt et proprement. */
export async function ping(http: Http): Promise<void> {
  await http.json("animethemes-ping", `${API}/anime?page%5Bsize%5D=1&t=${Date.now()}`, limiter);
}
