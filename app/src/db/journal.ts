import { resolveId } from "../catalog/catalog";
import { type JournalRow, latestByTheme, type Spot, type ThemeRow, type TierRow } from "../domain/journal";
import { db, type Placement } from "./db";

/** One gesture: the id and the date its rows (and the placements it dates) share. */
export type Stamp = { action: string; at: number };

type Distribute<T> = T extends JournalRow ? Omit<T, "id" | "action" | "at"> : never;
export type NewRow = Distribute<ThemeRow | TierRow>;

/** A clock set back by less than this does not reorder the rows; beyond, the clock is trusted again. */
const DRIFT_MS = 60_000;

/** 96 random bits: no two devices draw the same. */
function newActionId(): string {
  return [...crypto.getRandomValues(new Uint32Array(3))].map((n) => n.toString(36).padStart(7, "0")).join("");
}

/** Dates a new gesture, after every row already there. Inside a transaction that covers `db.journal`. */
export async function stamp(): Promise<Stamp> {
  const now = Date.now();
  const last = (await db.journal.orderBy("at").last())?.at ?? 0;
  return { action: newActionId(), at: last >= now && last - now < DRIFT_MS ? last + 1 : now };
}

/** The only way to write to the journal: appends the rows of one gesture, in the transaction of the action itself. */
export async function record({ action, at }: Stamp, rows: NewRow[]): Promise<void> {
  await db.journal.bulkAdd(rows.map((r, i) => ({ ...r, id: `${action}-${i}`, action, at })));
}

export function spotOf(p: Placement | null | undefined): Spot | null {
  if (!p) return null;
  return { tier: p.tier, order: p.order, ...(p.placedAt === undefined ? {} : { placedAt: p.placedAt }) };
}

/** Rows follow their opening's new id and keep their own; resolves to whether there were any. */
export async function migrateJournal(aliases: Record<string, string>): Promise<boolean> {
  const n = await db.journal
    .where("themeId")
    .anyOf(Object.keys(aliases))
    .modify((r) => {
      if ("themeId" in r) r.themeId = resolveId(r.themeId, aliases);
    });
  return n > 0;
}

/**
 * After placements changed without a gesture: one « align » row for each opening whose last row no longer tells
 * where it is. Openings the journal does not know stay out of it.
 */
export async function alignJournal(aliases: Record<string, string>): Promise<void> {
  const placed = new Map<string, Placement>();
  for (const p of await db.placements.toArray()) {
    const id = resolveId(p.themeId, aliases);
    // Same choice as the migration of the placements: on a collision the target's own one wins.
    if (id === p.themeId || !placed.has(id)) placed.set(id, p);
  }
  const rows: NewRow[] = [];
  for (const [themeId, { to: from }] of latestByTheme(await db.journal.toArray())) {
    const to = spotOf(placed.get(themeId));
    if (from?.tier !== to?.tier || from?.order !== to?.order) rows.push({ kind: "align", themeId, from, to });
  }
  if (rows.length > 0) await record(await stamp(), rows);
}
