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
export type AtEntry = { version: number | null; nsfw: boolean; videos: AtVideo[] };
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
    out.push({
      id: video.basename.replace(/\.webm$/, ""),
      anilistId,
      animeName: anime.name,
      sequence: t.sequence ?? 1,
      songTitle: t.song?.title ?? "",
      artists: (t.song?.artists ?? []).map((a) => a.name),
      year: anime.year ?? undefined,
      videoUrl: video.link ?? `https://v.animethemes.moe/${video.basename}`,
      hasNc: entry.videos.some((v) => v.nc),
      maxResolution: Math.max(0, ...entry.videos.map((v) => v.resolution ?? 0)),
    });
  }
  return out;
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
