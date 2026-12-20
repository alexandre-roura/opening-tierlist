import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { type Http, HttpError, RateLimiter } from "../http.ts";

const run = promisify(execFile);
const apiLimiter = new RateLimiter(60);
const oembedLimiter = new RateLimiter(120);
/** yt-dlp : au plus 60 recherches par minute, pour ne pas se faire bloquer par YouTube. */
const ytdlpLimiter = new RateLimiter(60);

export type YoutubeHit = { id?: string; title: string; views: number };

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
  return matchingHits(hits, songTitle, animeTitle, sequence)[0]?.views;
}

/** `part` en mots entiers dans `text` (les deux déjà normalisés). */
const hasWords = (text: string, part: string) => part !== "" && ` ${text} `.includes(` ${part} `);

/** En dessous de cette longueur, un titre (« RED », « &Z », « 01 ») se retrouve dans n'importe quelle vidéo. */
const SHORT_TITLE = 4;

/** Les résultats qui correspondent à l'opening, du plus vu au moins vu. */
export function matchingHits(
  hits: YoutubeHit[],
  songTitle: string,
  animeTitle?: string,
  sequence = 1,
  artists: string[] = [],
): YoutubeHit[] {
  const song = normalize(songTitle);
  const anime = animeTitle ? normalize(animeTitle) : "";
  const clean = hits.filter((h) => !/\btop \d+\b/.test(normalize(h.title)));
  // « <anime> opening <n> » collés : compte même quand un autre résultat nomme la chanson (titre japonais, copies).
  // Ni une autre saison ou série (« Naruto Shippuden opening 1 »), ni une compilation (« opening 1-7 »).
  const numbered = anime
    ? new RegExp(`(?:^|\\s)${anime} (?:opening|op) ?${sequence}(?!\\s+\\d+(?:\\s|$))(?:\\s|$)`, "u")
    : undefined;
  // D'abord le titre de la chanson ; sinon « <anime> … opening / op » (titres traduits, symboles).
  const names = [anime, ...artists.map(normalize)];
  let matching = clean.filter((h) => {
    const t = normalize(h.title);
    return hasWords(t, song) && (song.length >= SHORT_TITLE || names.some((n) => hasWords(t, n)));
  });
  if (matching.length && numbered)
    matching = clean.filter((h) => matching.includes(h) || numbered.test(normalize(h.title)));
  if (!matching.length && anime) {
    matching = clean.filter((h) => {
      const t = normalize(h.title);
      const m = t.match(/\b(?:opening|op)\s*(\d+)?\b/);
      // Un numéro d'opening différent (« Opening 5 » pour l'OP1) écarte le résultat.
      return t.includes(anime) && m !== null && (m[1] === undefined || Number(m[1]) === sequence);
    });
  }
  return [...matching].sort((a, b) => b.views - a.views);
}

const YT_ID = /^[A-Za-z0-9_-]{11}$/;

/**
 * Vidéo YouTube de secours : la plus vue des vidéos correspondantes dont l'intégration est autorisée
 * (`embeddable`), au plus `tries` vérifiées.
 */
export async function pickEmbeddable(
  matching: YoutubeHit[],
  embeddable: (id: string) => Promise<boolean>,
  tries = 3,
): Promise<string | undefined> {
  for (const h of matching.filter((h) => h.id && YT_ID.test(h.id)).slice(0, tries)) {
    if (await embeddable(h.id as string)) return h.id;
  }
  return undefined;
}

/** oEmbed répond 401 ou 403 quand l'auteur interdit l'intégration, 404 quand la vidéo n'existe plus. */
export async function isEmbeddable(http: Http, id: string): Promise<boolean> {
  try {
    await http.json(
      "youtube-oembed",
      `https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${id}`,
      oembedLimiter,
    );
    return true;
  } catch (err) {
    if (err instanceof HttpError && err.status < 500) return false;
    throw err;
  }
}

export function searchQuery(anime: string, sequence: number, song: string, artist?: string): string {
  return [anime, `opening ${sequence}`, song, artist].filter(Boolean).join(" ");
}

/** Deux recherches : la version anime, puis le clip de l'artiste (souvent bien plus vu). */
export function searchQueries(anime: string, sequence: number, song: string, artist?: string): string[] {
  const q = [searchQuery(anime, sequence, song, artist)];
  if (artist && song) q.push(`${artist} ${song}`);
  return q;
}

/** Réunit plusieurs listes de résultats, une seule fois par vidéo. */
export function mergeHits(lists: YoutubeHit[][]): YoutubeHit[] {
  const seen = new Set<string>();
  const out: YoutubeHit[] = [];
  for (const h of lists.flat()) {
    const key = h.id ?? h.title;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(h);
  }
  return out;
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
type ApiVideos = {
  items: Array<{ id: string; snippet: { title: string }; statistics: { viewCount?: string } }>;
};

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
    const file = join(this.cacheDir, "yt-dlp-v2", `${createHash("sha1").update(query).digest("hex")}.json`);
    if (!this.refresh) {
      const hit = await readFile(file, "utf8").catch(() => null);
      // Un cache tronqué (arrêt pendant l'écriture) compte comme absent.
      if (hit !== null) {
        try {
          return JSON.parse(hit) as YoutubeHit[];
        } catch {}
      }
    }
    await ytdlpLimiter.wait();
    // `ytsearch5:` ne renvoie plus rien (yt-dlp 2026.12.06) ; la page de résultats marche.
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
    const { stdout } = await run(
      "yt-dlp",
      ["--flat-playlist", "--playlist-end", "8", "-J", "--no-warnings", "--", url],
      {
        maxBuffer: 20 * 1024 * 1024,
        timeout: 60_000,
      },
    );
    const data = JSON.parse(stdout) as {
      entries?: Array<{ id?: string; title?: string; view_count?: number | null }>;
    };
    const hits = (data.entries ?? [])
      .filter((e) => e.title && typeof e.view_count === "number")
      .map((e) => ({
        ...(e.id ? { id: e.id } : {}),
        title: e.title as string,
        views: e.view_count as number,
      }));
    await mkdir(join(this.cacheDir, "yt-dlp-v2"), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(hits));
    await rename(tmp, file);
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
    return videos.items.map((v) => ({
      id: v.id,
      title: v.snippet.title,
      views: Number(v.statistics.viewCount ?? 0),
    }));
  }
}
