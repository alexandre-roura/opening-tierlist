import type { Theme } from "../catalog/types";
import { db } from "../db/db";
import { byOrder } from "../domain/order";
import { type YouTubeClient, YouTubeError } from "./api";
import { planSync, wantedVideos } from "./plan";

/** Settings row holding the id of the playlist the app made. */
export const PLAYLIST_KEY = "ytPlaylist";

export type SyncResult = { playlistId: string; added: number; removed: number; missing: number };

export async function storedPlaylist(): Promise<string | null> {
  const v = (await db.settings.get(PLAYLIST_KEY))?.value;
  return typeof v === "string" && v ? v : null;
}

/**
 * Makes the playlist hold the openings of the top tiers: creates it the first time (or when it was deleted),
 * adds what is missing, removes the catalog videos that left the top tiers. Stops at the first error: what was
 * done stays done, and the next run picks up from there.
 */
export async function syncPlaylist(yt: YouTubeClient, themes: readonly Theme[]): Promise<SyncResult> {
  const [placements, tiers] = await Promise.all([db.placements.toArray(), db.tiers.toArray()]);
  const byId = new Map(themes.map((t) => [t.id, t]));
  const { videoIds, missing } = wantedVideos(placements, tiers.sort(byOrder), byId);
  const catalogVideos = new Set(themes.flatMap((t) => (t.video.youtube ? [t.video.youtube] : [])));

  let playlistId = await storedPlaylist();
  if (playlistId && !(await yt.playlistExists(playlistId))) playlistId = null;
  if (!playlistId) {
    playlistId = await yt.createPlaylist();
    await db.settings.put({ key: PLAYLIST_KEY, value: playlistId });
  }

  const plan = planSync(videoIds, await yt.listItems(playlistId), catalogVideos);
  let added = 0;
  let removed = 0;
  for (const itemId of plan.remove) {
    await yt.removeItem(itemId);
    removed++;
  }
  for (const videoId of plan.add) {
    try {
      await yt.addItem(playlistId, videoId);
      added++;
    } catch (e) {
      // A clip removed from YouTube since the catalog was built: skipped, the others still go in.
      if (e instanceof YouTubeError && (e.status === 404 || e.reason === "videoNotFound")) continue;
      throw e;
    }
  }
  return { playlistId, added, removed, missing: missing.length };
}

export const playlistUrl = (id: string) =>
  `https://music.youtube.com/playlist?list=${encodeURIComponent(id)}`;
