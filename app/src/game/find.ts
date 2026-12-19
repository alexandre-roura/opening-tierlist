import type { Theme } from "../catalog/types";
import type { Placement } from "../db/db";
import type { TierDef } from "../domain/tiers";
import { fold } from "../list/filter";

export type Found = { theme: Theme; tier: TierDef };

/**
 * What the search may know: the ranked openings still in the catalogue, in the board's order. An opening not played
 * yet is never in here, so nothing it returns (nor its count) gives one away.
 */
export function searchable(
  placements: readonly Placement[],
  byId: ReadonlyMap<string, Theme>,
  tiers: readonly TierDef[],
): Found[] {
  const tierById = new Map(tiers.map((t) => [t.id, t]));
  return placements.flatMap((p) => {
    const theme = byId.get(p.themeId);
    const tier = tierById.get(p.tier);
    return theme && tier ? [{ theme, tier }] : [];
  });
}

const squash = (s: string) => s.replaceAll(" ", "");

/** How well the opening answers (0 best), null when a word is missing. `q` is folded and not empty. */
function scoreOf({ anime, song, kind, sequence }: Theme, q: string): number | null {
  const titles = [anime.title, anime.titleFr ?? "", song.title].map(fold).filter(Boolean);
  const artists = song.artists.map(fold);
  const text = ` ${[...titles, ...artists, fold(anime.franchise)].join(" ")}`;
  // « rezero » finds « Re:ZERO » too.
  const joined = titles.map(squash);
  const number = `${kind}${sequence}`.toLowerCase();
  const words = q.split(" ");
  if (!words.every((w) => w === number || text.includes(w) || joined.some((t) => t.includes(w)))) return null;
  if (titles.includes(q) || joined.includes(q)) return 0;
  if ([...titles, ...joined].some((t) => t.startsWith(q))) return 1;
  if (artists.some((a) => a.startsWith(q))) return 2;
  if (words.every((w) => w === number || text.includes(` ${w}`))) return 3;
  return 4;
}

/**
 * The openings that hold every word of `query`, in any order, without accents nor case: titles that start with it
 * first, the middle of a word last, then the board's order. An empty query finds nothing.
 */
export function findOpenings(openings: readonly Found[], query: string): Found[] {
  const q = fold(query);
  if (!q) return [];
  return openings
    .flatMap((found) => {
      const score = scoreOf(found.theme, q);
      return score === null ? [] : [{ found, score }];
    })
    .sort((a, b) => a.score - b.score)
    .map(({ found }) => found);
}
