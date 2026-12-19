import { db } from "./db";

export type LastActivity = {
  /** The last gesture on the tier list, whatever it was; null when none is dated. */
  at: number | null;
  /** When openings were last put in their tier, from the undo history: it dates some placements older than the journal. */
  ranked: Map<string, number>;
};

export function lastActivity(): Promise<LastActivity> {
  return db.transaction("r", db.journal, db.history, async () => {
    // « align » is no gesture: an import or a catalog change wrote it.
    const row = await db.journal
      .orderBy("at")
      .reverse()
      .filter((r) => r.kind !== "align")
      .first();
    const history = await db.history.orderBy("id").toArray();
    const ranked = new Map<string, number>();
    for (const h of history) {
      if (h.kind === "tier-delete" || !h.after || h.before?.tier === h.after.tier) continue;
      ranked.set(h.themeId, h.at);
    }
    const dates = [row?.at, history.at(-1)?.at].filter((d) => d !== undefined);
    return { at: dates.length > 0 ? Math.max(...dates) : null, ranked };
  });
}
