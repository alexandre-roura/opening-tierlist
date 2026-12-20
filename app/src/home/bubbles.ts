import type { Theme } from "../catalog/types";
import type { Placement } from "../db/db";

/** One anime, all its seasons together: the picture of its best opening, and how many of its openings are ranked. */
export type Bubble = { key: string; thumb: string; count: number };

/**
 * The animes of the ranked openings (`placements`, best first), in the order they joined the tier list, so that the
 * constellation grows without moving. Over `max`, the best ranked ones.
 */
export function bubblesOf(
  placements: readonly Placement[],
  byId: ReadonlyMap<string, Theme>,
  max: number,
): Bubble[] {
  const animes = new Map<string, Bubble & { since: number }>();
  for (const p of placements) {
    const theme = byId.get(p.themeId);
    const key = theme?.anime.franchise ?? p.snapshot.anime;
    const at = p.placedAt ?? 0;
    const known = animes.get(key);
    if (known) {
      known.count += 1;
      known.since = Math.min(known.since, at);
    } else animes.set(key, { key, thumb: theme?.thumb ?? p.snapshot.thumb, count: 1, since: at });
  }
  return [...animes.values()]
    .slice(0, max)
    .sort((a, b) => a.since - b.since || (a.key < b.key ? -1 : 1))
    .map(({ key, thumb, count }) => ({ key, thumb, count }));
}

export type Box = { left: number; top: number; right: number; bottom: number };
export type Spot = { x: number; y: number; size: number };

const GAP = 10;

/** The i-th number of a sequence that spreads evenly between 0 and 1 (Halton). */
function spread(i: number, base: number): number {
  let part = 1;
  let sum = 0;
  for (let n = i; n > 0; n = Math.floor(n / base)) {
    part /= base;
    sum += part * (n % base);
  }
  return sum;
}

/** A place in the sky for each size, off what is `taken` and off each other; null for those that find no room. */
export function placeBubbles(
  sizes: readonly number[],
  width: number,
  height: number,
  taken: readonly Box[],
): (Spot | null)[] {
  const placed: Spot[] = [];
  let i = 1;
  return sizes.map((size) => {
    const r = size / 2 + GAP;
    for (let tries = 0; tries < 150; tries += 1, i += 1) {
      const x = r + spread(i, 2) * (width - 2 * r);
      const y = r + spread(i, 3) * (height - 2 * r);
      if (taken.some((b) => x > b.left - r && x < b.right + r && y > b.top - r && y < b.bottom + r)) continue;
      if (placed.some((s) => Math.hypot(s.x - x, s.y - y) < r + s.size / 2)) continue;
      const spot = { x, y, size };
      placed.push(spot);
      i += 1;
      return spot;
    }
    return null;
  });
}

/** Each bubble joined to its two nearest, as pairs of indexes; never further than `reach`. */
export function linksOf(spots: readonly (Spot | null)[], reach: number): [number, number][] {
  const links = new Map<string, [number, number]>();
  spots.forEach((a, i) => {
    if (!a) return;
    spots
      .flatMap((b, j) => (b && j !== i ? [{ j, d: Math.hypot(a.x - b.x, a.y - b.y) }] : []))
      .sort((p, q) => p.d - q.d)
      .slice(0, 2)
      .forEach(({ j, d }) => {
        const pair: [number, number] = i < j ? [i, j] : [j, i];
        if (d < reach) links.set(pair.join(), pair);
      });
  });
  return [...links.values()];
}
