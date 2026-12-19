/**
 * A pause this long ends the evening. Longer than a film or a dinner in the middle of a game, shorter than any gap
 * between an afternoon and the evening after it.
 */
export const EVENING_GAP_MS = 3 * 60 * 60 * 1000;

/** Two rows of five tiles (see `mosaicColumns`). */
export const RECENT_MAX = 10;

/** Whether `lastActivity` belongs to an earlier evening; false when nothing dated ever happened. */
export const isNewEvening = (now: number, lastActivity: number | null): boolean =>
  lastActivity !== null && now - lastActivity >= EVENING_GAP_MS;

/**
 * The last openings ranked, latest first. A placement older than the journal has no date: `fallback` (by theme id)
 * may know it; otherwise it is left out, since nothing says when it was ranked.
 */
export function recentlyRanked<P extends { themeId: string; placedAt?: number }>(
  placements: readonly P[],
  fallback: ReadonlyMap<string, number> = new Map(),
  max = RECENT_MAX,
): P[] {
  return placements
    .flatMap((p) => {
      const at = p.placedAt ?? fallback.get(p.themeId);
      return at === undefined ? [] : [{ p, at }];
    })
    .sort((a, b) => b.at - a.at)
    .slice(0, max)
    .map(({ p }) => p);
}

/** Columns of the mosaic: up to five openings on one row, then two full rows (an odd last one is left out). */
export const mosaicColumns = (count: number): number => (count <= 5 ? count : Math.floor(count / 2));
