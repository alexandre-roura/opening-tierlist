import { useLiveQuery } from "dexie-react-hooks";
import { byOrder } from "../domain/order";
import type { QueueState } from "../domain/queue";
import type { Scores } from "../domain/rating";
import type { TierDef } from "../domain/tiers";
import { db, type Placement, type Report } from "./db";

/** Placements sorted by tier position, then by order within the tier. */
export function usePlacements(): Placement[] | undefined {
  return useLiveQuery(async () => {
    const [rows, tiers] = await Promise.all([db.placements.toArray(), db.tiers.toArray()]);
    const position = new Map(tiers.sort(byOrder).map((t, i) => [t.id, i]));
    const pos = (p: Placement) => position.get(p.tier) ?? tiers.length;
    return rows.sort((a, b) => pos(a) - pos(b) || byOrder(a, b));
  });
}

/** The tiers, sorted by `order`. */
export function useTiers(): TierDef[] | undefined {
  return useLiveQuery(async () => (await db.tiers.toArray()).sort(byOrder));
}

export function useQueueState(): QueueState | undefined {
  return useLiveQuery(async () => (await db.meta.get("queue"))?.value);
}

/** The openings marked « à revoir », oldest mark first. */
export function useFlags(): ReadonlySet<string> | undefined {
  return useLiveQuery(
    async () =>
      new Set(
        (await db.flags.toArray()).sort((a, b) => a.at - b.at).map((f) => f.themeId),
      ) as ReadonlySet<string>,
  );
}

const NO_SCORES: Scores = {};

/** The scores given to this opening (empty when none, or without an opening); undefined while loading. */
export function useScores(themeId: string | null | undefined): Scores | undefined {
  return useLiveQuery(
    async () => (themeId ? ((await db.ratings.get(themeId))?.scores ?? NO_SCORES) : NO_SCORES),
    [themeId],
  );
}

/**
 * Like useScores, tagged with the opening they belong to: while the query for a new opening is in flight, the last
 * result (another opening's scores) can be told apart.
 */
export function useScoresOf(themeId: string | null): { themeId: string; scores: Scores } | undefined {
  return useLiveQuery(
    async () =>
      themeId ? { themeId, scores: (await db.ratings.get(themeId))?.scores ?? NO_SCORES } : undefined,
    [themeId],
  );
}

/** Les signalements d'un opening ; undefined pendant le chargement. */
export function useReportsOf(themeId: string): Report[] | undefined {
  return useLiveQuery(() => db.reports.where("themeId").equals(themeId).toArray(), [themeId]);
}

export function useReports(): Report[] | undefined {
  return useLiveQuery(() => db.reports.toArray());
}
