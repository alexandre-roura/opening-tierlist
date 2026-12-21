const API = "https://www.googleapis.com/youtube/v3";
export const PLAYLIST_TITLE = "Openings S/A";

/** A YouTube Data API error: `reason` is Google's (quotaExceeded, playlistNotFound…), `status` the HTTP one. */
export class YouTubeError extends Error {
  constructor(
    readonly status: number,
    readonly reason: string,
  ) {
    super(`YouTube ${status} ${reason}`);
  }
}

export const isQuota = (e: unknown): boolean =>
  e instanceof YouTubeError && /quota|rateLimit/i.test(e.reason);

export type PlaylistItem = { itemId: string; videoId: string; position: number };
/** A title of a playlist, as YouTube shows it. */
export type PlaylistTitle = { itemId: string; title: string; artist: string; thumb: string | null };
export type Playlist = { id: string; title: string; count: number; privacy: string };

type Fetch = typeof fetch;

/** Unités de quota par appel (YouTube Data API v3) : une lecture 1, une écriture 50. */
export const COST = { read: 1, write: 50 } as const;

/**
 * The calls the app makes. `onSpend` hears each call's quota cost (the local quota counter).
 */
export function youtubeClient(
  token: string,
  fetchFn: Fetch = fetch,
  onSpend: (units: number) => void = () => {},
) {
  async function call<T>(method: string, path: string, query: Record<string, string>, body?: unknown) {
    onSpend(method === "GET" ? COST.read : COST.write);
    const res = await fetchFn(`${API}/${path}?${new URLSearchParams(query)}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const json = (await res.json().catch(() => null)) as {
        error?: { errors?: { reason?: string }[] };
      } | null;
      throw new YouTubeError(res.status, json?.error?.errors?.[0]?.reason ?? "unknown");
    }
    return (res.status === 204 ? null : await res.json()) as T;
  }

  async function pages<T>(path: string, query: Record<string, string>): Promise<T[]> {
    const all: T[] = [];
    let pageToken = "";
    do {
      const r = await call<{ nextPageToken?: string; items?: T[] }>("GET", path, {
        ...query,
        maxResults: "50",
        ...(pageToken ? { pageToken } : {}),
      });
      all.push(...(r.items ?? []));
      pageToken = r.nextPageToken ?? "";
    } while (pageToken);
    return all;
  }

  type RawItem = { id: string; snippet: { position: number; resourceId: { videoId: string } } };
  const toItem = (it: RawItem): PlaylistItem => ({
    itemId: it.id,
    videoId: it.snippet.resourceId.videoId,
    position: it.snippet.position,
  });

  return {
    /** La chaîne du compte connecté (son id et son nom). */
    async myChannel(): Promise<{ id: string; title: string } | null> {
      const r = await call<{ items?: { id: string; snippet: { title: string } }[] }>("GET", "channels", {
        part: "snippet",
        mine: "true",
      });
      const c = r.items?.[0];
      return c?.id ? { id: c.id, title: c.snippet.title } : null;
    },

    /** Toutes les playlists du compte. */
    async myPlaylists(): Promise<Playlist[]> {
      const raw = await pages<{
        id: string;
        snippet: { title: string };
        contentDetails: { itemCount: number };
        status?: { privacyStatus?: string };
      }>("playlists", { part: "snippet,contentDetails,status", mine: "true" });
      return raw.map((p) => ({
        id: p.id,
        title: p.snippet.title,
        count: p.contentDetails.itemCount,
        privacy: p.status?.privacyStatus ?? "private",
      }));
    },

    /** True when the playlist still exists on the signed-in account. */
    async playlistExists(id: string): Promise<boolean> {
      const r = await call<{ items?: unknown[] }>("GET", "playlists", { part: "id", id }).catch(
        (e: unknown) => {
          if (e instanceof YouTubeError && e.status === 404) return { items: [] };
          throw e;
        },
      );
      return (r?.items?.length ?? 0) > 0;
    },

    async createPlaylist(title = PLAYLIST_TITLE): Promise<string> {
      const r = await call<{ id: string }>(
        "POST",
        "playlists",
        { part: "snippet,status" },
        { snippet: { title }, status: { privacyStatus: "private" } },
      );
      return r.id;
    },

    async listItems(playlistId: string): Promise<PlaylistItem[]> {
      return (await pages<RawItem>("playlistItems", { part: "snippet", playlistId })).map(toItem);
    },

    /** Cinquante titres de la playlist à partir de `pageToken`, et de quoi lire la suite (une lecture). */
    async titles(
      playlistId: string,
      pageToken = "",
    ): Promise<{ titles: PlaylistTitle[]; next: string | null }> {
      const r = await call<{
        nextPageToken?: string;
        items?: {
          id: string;
          snippet: {
            title: string;
            videoOwnerChannelTitle?: string;
            thumbnails?: Record<string, { url: string }>;
          };
        }[];
      }>("GET", "playlistItems", {
        part: "snippet",
        playlistId,
        maxResults: "50",
        ...(pageToken ? { pageToken } : {}),
      });
      return {
        titles: (r.items ?? []).map(({ id, snippet: s }) => ({
          itemId: id,
          title: s.title,
          // YouTube Music's own channels are named « Artist - Topic ».
          artist: (s.videoOwnerChannelTitle ?? "").replace(/ - Topic$/, ""),
          thumb: (s.thumbnails?.medium ?? s.thumbnails?.default)?.url ?? null,
        })),
        next: r.nextPageToken ?? null,
      };
    },

    /** Les éléments de la playlist qui sont l'une de ces vidéos (une lecture par vidéo). */
    async itemsOf(playlistId: string, videoIds: readonly string[]): Promise<PlaylistItem[]> {
      const found: PlaylistItem[] = [];
      for (const videoId of videoIds) {
        const r = await call<{ items?: RawItem[] }>("GET", "playlistItems", {
          part: "snippet",
          playlistId,
          videoId,
        }).catch((e: unknown) => {
          if (e instanceof YouTubeError && e.status === 404) return { items: [] };
          throw e;
        });
        found.push(...(r.items ?? []).map(toItem));
      }
      return found;
    },

    async addItem(playlistId: string, videoId: string, position?: number): Promise<string> {
      const r = await call<{ id: string }>(
        "POST",
        "playlistItems",
        { part: "snippet" },
        {
          snippet: {
            playlistId,
            resourceId: { kind: "youtube#video", videoId },
            ...(position !== undefined ? { position } : {}),
          },
        },
      );
      return r.id;
    },

    moveItem(item: PlaylistItem, playlistId: string, position: number): Promise<unknown> {
      return call(
        "PUT",
        "playlistItems",
        { part: "snippet" },
        {
          id: item.itemId,
          snippet: { playlistId, position, resourceId: { kind: "youtube#video", videoId: item.videoId } },
        },
      );
    },

    removeItem(itemId: string): Promise<unknown> {
      return call("DELETE", "playlistItems", { id: itemId });
    },
  };
}

export type YouTubeClient = ReturnType<typeof youtubeClient>;
