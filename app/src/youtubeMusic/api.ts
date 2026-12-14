import type { PlaylistItem } from "./plan";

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

type Fetch = typeof fetch;

export function youtubeClient(token: string, fetchFn: Fetch = fetch) {
  async function call<T>(method: string, path: string, query: Record<string, string>, body?: unknown) {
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

  return {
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

    async createPlaylist(): Promise<string> {
      const r = await call<{ id: string }>(
        "POST",
        "playlists",
        { part: "snippet,status" },
        { snippet: { title: PLAYLIST_TITLE }, status: { privacyStatus: "private" } },
      );
      return r.id;
    },

    async listItems(playlistId: string): Promise<PlaylistItem[]> {
      const items: PlaylistItem[] = [];
      let pageToken = "";
      do {
        const r = await call<{
          nextPageToken?: string;
          items?: { id: string; snippet: { resourceId: { videoId: string } } }[];
        }>("GET", "playlistItems", {
          part: "snippet",
          playlistId,
          maxResults: "50",
          ...(pageToken ? { pageToken } : {}),
        });
        for (const it of r.items ?? []) items.push({ itemId: it.id, videoId: it.snippet.resourceId.videoId });
        pageToken = r.nextPageToken ?? "";
      } while (pageToken);
      return items;
    },

    addItem(playlistId: string, videoId: string): Promise<unknown> {
      return call(
        "POST",
        "playlistItems",
        { part: "snippet" },
        { snippet: { playlistId, resourceId: { kind: "youtube#video", videoId } } },
      );
    },

    removeItem(itemId: string): Promise<unknown> {
      return call("DELETE", "playlistItems", { id: itemId });
    },
  };
}

export type YouTubeClient = ReturnType<typeof youtubeClient>;
