import { useLiveQuery } from "dexie-react-hooks";
import { byOrder } from "../domain/order";
import type { QueueState } from "../domain/queue";
import type { TierDef } from "../domain/tiers";
import { db, type Placement } from "./db";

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

export function useRankedCount(): number | undefined {
  return useLiveQuery(() => db.placements.count());
}
