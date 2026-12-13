import type { Theme } from "../catalog/types";

export type QueueState = {
  seed: number;
  draws: number;
  current: string | null;
  lastFranchise: string | null;
};
/** `seq`: the queue's `draws` when skipped, to order skips made at the same ranked count (older entries lack it). */
export type SkipEntry = { themeId: string; atRanked: number; seq?: number };

export const SKIP_COOLDOWN = 5;

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pickNext(i: {
  themes: Theme[];
  placedIds: Set<string>;
  skipped: SkipEntry[];
  rankedCount: number;
  state: QueueState;
}): string | null {
  const pool = i.themes
    .filter((t) => t.kind === "OP" && !i.placedIds.has(t.id))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (pool.length === 0) return null;

  const skipAt = new Map(i.skipped.map((s) => [s.themeId, s.atRanked]));
  const isResting = (t: Theme) => {
    const at = skipAt.get(t.id);
    return at !== undefined && i.rankedCount - at < SKIP_COOLDOWN;
  };
  const eligible = pool.filter((t) => !isResting(t));
  if (eligible.length === 0) {
    // Oldest skip first: by ranked count, then by skip order, so skipping all of them cycles through every one.
    const seqOf = new Map(i.skipped.map((s) => [s.themeId, s.seq ?? -1]));
    const resting = pool
      .filter(isResting)
      .sort(
        (a, b) =>
          (skipAt.get(a.id) ?? 0) - (skipAt.get(b.id) ?? 0) ||
          (seqOf.get(a.id) ?? -1) - (seqOf.get(b.id) ?? -1),
      );
    return resting[0]?.id ?? null;
  }

  const other = eligible.filter((t) => t.anime.franchise !== i.state.lastFranchise);
  const choices = other.length > 0 ? other : eligible;
  const index = Math.floor(mulberry32(i.state.seed + i.state.draws)() * choices.length);
  return choices[index]?.id ?? null;
}

/**
 * The openings the queue may draw next: after ranking the current one, then after skipping it (often the same).
 * For preloading only: nothing here is written, and the actual draw stays `pickNext`.
 */
export function upcomingIds(i: Parameters<typeof pickNext>[0]): string[] {
  const current = i.state.current;
  if (current === null) return [];
  const franchise = i.themes.find((t) => t.id === current)?.anime.franchise ?? i.state.lastFranchise;
  const state: QueueState = { ...i.state, draws: i.state.draws + 1, lastFranchise: franchise };
  const skipped = i.skipped.filter((s) => s.themeId !== current);
  const afterRank = pickNext({
    ...i,
    placedIds: new Set([...i.placedIds, current]),
    skipped,
    rankedCount: i.rankedCount + 1,
    state,
  });
  const afterSkip = pickNext({
    ...i,
    skipped: [...skipped, { themeId: current, atRanked: i.rankedCount, seq: i.state.draws }],
    state,
  });
  return [...new Set([afterRank, afterSkip])].filter((id): id is string => id !== null && id !== current);
}
