import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { type Http, RateLimiter } from "../http.ts";

const run = promisify(execFile);
const apiLimiter = new RateLimiter(60);

export type YoutubeHit = { title: string; views: number };

function normalize(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/**
 * Vues de l'opening : la vidéo la plus vue parmi les résultats dont le titre contient le titre de la chanson
 * (évite les compilations « top 100 openings »). `undefined` si rien ne correspond.
 */
export function bestViews(
  hits: YoutubeHit[],
  songTitle: string,
  animeTitle?: string,
  sequence = 1,
): number | undefined {
  const song = normalize(songTitle);
  const anime = animeTitle ? normalize(animeTitle) : "";
  const clean = hits.filter((h) => !/\btop \d+\b/.test(normalize(h.title)));
  // D'abord le titre de la chanson ; sinon « <anime> … opening / op » (titres traduits, symboles).
  let matching = song ? clean.filter((h) => normalize(h.title).includes(song)) : [];
  if (!matching.length && anime) {
    matching = clean.filter((h) => {
      const t = normalize(h.title);
      const m = t.match(/\b(?:opening|op)\s*(\d+)?\b/);
      // Un numéro d'opening différent (« Opening 5 » pour l'OP1) écarte le résultat.
      return t.includes(anime) && m !== null && (m[1] === undefined || Number(m[1]) === sequence);
    });
  }
  if (!matching.length) return undefined;
  return Math.max(...matching.map((h) => h.views));
}

export function searchQuery(anime: string, sequence: number, song: string, artist?: string): string {
  return [anime, `opening ${sequence}`, song, artist].filter(Boolean).join(" ");
}

export type YoutubeMode = "api" | "yt-dlp" | "off";

export async function detectMode(disabled: boolean): Promise<YoutubeMode> {
  if (disabled) return "off";
  if (process.env.YOUTUBE_API_KEY) return "api";
  try {
    await run("yt-dlp", ["--version"]);
    return "yt-dlp";
  } catch {
    return "off";
  }
}

type ApiSearch = { items: Array<{ id: { videoId: string } }> };
type ApiVideos = { items: Array<{ snippet: { title: string }; statistics: { viewCount?: string } }> };

/** Résultats de recherche YouTube avec leurs vues, mis en cache sur disque. */
export class YoutubeSearch {
  constructor(
    private readonly http: Http,
    private readonly mode: YoutubeMode,
    private readonly cacheDir: string,
    private readonly refresh = false,
  ) {}

  async search(query: string): Promise<YoutubeHit[]> {
    if (this.mode === "off") return [];
    if (this.mode === "api") return this.searchApi(query);
    const file = join(this.cacheDir, "yt-dlp", `${createHash("sha1").update(query).digest("hex")}.json`);
    if (!this.refresh) {
      const hit = await readFile(file, "utf8").catch(() => null);
      if (hit !== null) return JSON.parse(hit) as YoutubeHit[];
    }
    const { stdout } = await run("yt-dlp", ["--flat-playlist", "-J", "--no-warnings", `ytsearch5:${query}`], {
      maxBuffer: 20 * 1024 * 1024,
      timeout: 60_000,
    });
    const data = JSON.parse(stdout) as { entries?: Array<{ title?: string; view_count?: number | null }> };
    const hits = (data.entries ?? [])
      .filter((e) => e.title && typeof e.view_count === "number")
      .map((e) => ({ title: e.title as string, views: e.view_count as number }));
    await mkdir(join(this.cacheDir, "yt-dlp"), { recursive: true });
    await writeFile(file, JSON.stringify(hits));
    return hits;
  }

  private async searchApi(query: string): Promise<YoutubeHit[]> {
    const key = process.env.YOUTUBE_API_KEY ?? "";
    const q = new URLSearchParams({ part: "id", type: "video", maxResults: "5", q: query });
    // La clé ne fait pas partie de la clé de cache : elle est ajoutée par un en-tête.
    const search = await this.http.json<ApiSearch>(
      "youtube",
      `https://www.googleapis.com/youtube/v3/search?${q}`,
      apiLimiter,
      { headers: { "X-Goog-Api-Key": key } },
    );
    const ids = search.items.map((i) => i.id.videoId).join(",");
    if (!ids) return [];
    const videos = await this.http.json<ApiVideos>(
      "youtube",
      `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${ids}`,
      apiLimiter,
      { headers: { "X-Goog-Api-Key": key } },
    );
    return videos.items.map((v) => ({ title: v.snippet.title, views: Number(v.statistics.viewCount ?? 0) }));
  }
}
