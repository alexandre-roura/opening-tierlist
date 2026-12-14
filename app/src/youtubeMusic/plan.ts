import type { Theme } from "../catalog/types";
import type { Placement } from "../db/db";
import { byOrder } from "../domain/order";
import type { TierDef } from "../domain/tiers";

/** How many tiers, from the top, go to the playlist: S and A with the default tiers. */
export const TOP_TIERS = 2;

export type PlaylistItem = { itemId: string; videoId: string };
export type SyncPlan = { add: string[]; remove: string[] };

/**
 * The YouTube videos of the openings ranked in the top tiers, best tier first then in the tier's order. An opening
 * without a YouTube clip is listed in `missing`.
 */
export function wantedVideos(
  placements: readonly Placement[],
  tiers: readonly TierDef[],
  byId: ReadonlyMap<string, Theme>,
): { videoIds: string[]; missing: string[] } {
  const top = tiers.slice(0, TOP_TIERS).map((t) => t.id);
  const videoIds: string[] = [];
  const missing: string[] = [];
  for (const tier of top) {
    const rows = placements.filter((p) => p.tier === tier).sort(byOrder);
    for (const p of rows) {
      const id = byId.get(p.themeId)?.video.youtube;
      if (!id) missing.push(p.themeId);
      else if (!videoIds.includes(id)) videoIds.push(id);
    }
  }
  return { videoIds, missing };
}

/**
 * What to add and remove so the playlist holds the wanted videos. Only videos of the catalog are ever removed
 * (an opening that left the top tiers, or a duplicate): a song added by hand stays.
 */
export function planSync(
  wanted: readonly string[],
  items: readonly PlaylistItem[],
  catalogVideos: ReadonlySet<string>,
): SyncPlan {
  const want = new Set(wanted);
  const kept = new Set<string>();
  const remove: string[] = [];
  for (const item of items) {
    if (!catalogVideos.has(item.videoId)) continue;
    if (want.has(item.videoId) && !kept.has(item.videoId)) kept.add(item.videoId);
    else remove.push(item.itemId);
  }
  return { add: wanted.filter((v) => !kept.has(v)), remove };
}
