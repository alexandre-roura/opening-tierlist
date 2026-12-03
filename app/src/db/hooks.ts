import { useLiveQuery } from "dexie-react-hooks";
import type { QueueState } from "../domain/queue";
import { TIERS } from "../domain/tiers";
import { db, type Placement } from "./db";

export function usePlacements(): Placement[] | undefined {
  return useLiveQuery(async () => {
    const rows = await db.placements.toArray();
    return rows.sort((a, b) => {
      const t = TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier);
      if (t !== 0) return t;
      return a.order < b.order ? -1 : a.order > b.order ? 1 : 0;
    });
  });
}

export function useQueueState(): QueueState | undefined {
  return useLiveQuery(async () => (await db.meta.get("queue"))?.value);
}

export function useRankedCount(): number | undefined {
  return useLiveQuery(() => db.placements.count());
}
