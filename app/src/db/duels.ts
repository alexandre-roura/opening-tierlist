import { resolveId } from "../catalog/catalog";
import { type DuelState, orderOf, reconcile, renameIds, settle, startDuel } from "../domain/duel";
import { byOrder, keyAt } from "../domain/order";
import type { Tier } from "../domain/tiers";
import { getCatalog, pushHistory, reorderRows } from "./actions";
import { db, type Placement } from "./db";
import { readDuel, writeDuel } from "./duelRows";
import { record, stamp } from "./journal";
import { writeRedo } from "./redo";

const tables = () => [db.placements, db.history, db.meta, db.journal];

const rowsOf = async (tier: Tier): Promise<Placement[]> =>
  (await db.placements.where("tier").equals(tier).toArray()).sort(byOrder);

const idsOf = (rows: Placement[]) => rows.map((p) => p.themeId);

/** The stored duel of a tier, brought to the catalogue's current ids and to the tier as it is now. */
async function currentDuel(tier: Tier, rows: Placement[]): Promise<DuelState | null> {
  const stored = await readDuel(tier);
  if (!stored) return null;
  const { aliases } = getCatalog();
  return reconcile(
    renameIds(stored, (id) => resolveId(id, aliases)),
    idsOf(rows),
  );
}

/**
 * A visit to a tier's duels: what its « Annuler » goes back to, and, once it wrote, its entry in the history and its
 * gesture in the journal with the number of rows it has there.
 */
export type DuelSession = {
  before: DuelState | null;
  entryId: number | null;
  gesture?: { action: string; rows: number };
};

/**
 * Opens a tier's duels where they were left (the tier may have changed since), or new ones. Null when the tier has
 * fewer than two openings. Nothing is written.
 */
export function openDuel(tier: Tier): Promise<{ state: DuelState; session: DuelSession } | null> {
  return db.transaction("r", tables(), async () => {
    const rows = await rowsOf(tier);
    if (rows.length < 2) return null;
    const before = await readDuel(tier);
    const state = (await currentDuel(tier, rows)) ?? startDuel(idsOf(rows));
    return { state, session: { before, entryId: null } };
  });
}

export const saveDuel = writeDuel;

/** The tier's order keys, best first: its own ones, dealt again. New ones if two were equal. */
function keysFor(rows: Placement[]): string[] {
  const own = rows.map((p) => p.order);
  if (new Set(own).size === own.length) return own;
  const keys: string[] = [];
  for (const _ of rows) keys.push(keyAt(keys, keys.length));
  return keys;
}

/**
 * Writes the order known so far in the tier. A session makes one history entry, however many times it writes, so that
 * one « Annuler » takes it all back. Resolves to whether the session changed the tier.
 */
export function applyDuel(tier: Tier, session: DuelSession): Promise<boolean> {
  return db.transaction("rw", tables(), async () => {
    const rows = await rowsOf(tier);
    const state = await currentDuel(tier, rows);
    if (!state) return session.entryId !== null;
    const keys = keysFor(rows);
    const byId = new Map(rows.map((p) => [p.themeId, p]));
    const changed = orderOf(state).flatMap((id, i) => {
      const p = byId.get(id);
      return p && p.order !== keys[i] ? [{ ...p, order: keys[i] as string }] : [];
    });
    await writeDuel(tier, settle(state));
    if (changed.length > 0) {
      await db.placements.bulkPut(changed);
      const last = await db.history.orderBy("id").last();
      if (session.entryId === null || last?.id !== session.entryId) {
        session.gesture = { action: (await stamp()).action, rows: 0 };
        session.entryId = await pushHistory({
          kind: "duel",
          tier,
          before: rows,
          duelBefore: session.before,
          action: session.gesture.action,
        });
      } else {
        // The same visit goes on: nothing undone before it can be redone any more.
        await writeRedo([]);
      }
      // One gesture for the whole visit, as it has one « Annuler ».
      const gesture = session.gesture as { action: string; rows: number };
      const moved = reorderRows(rows, changed);
      await record({ action: gesture.action, at: (await stamp()).at }, moved, gesture.rows);
      gesture.rows += moved.length;
    }
    return session.entryId !== null;
  });
}
