import { loadCatalog, resolveId } from "../catalog/catalog";
import type { Theme } from "../catalog/types";
import { byOrder, keyAt } from "../domain/order";
import { pickNext, type QueueState, type SkipEntry } from "../domain/queue";
import { cleanLabel, isTierColor, MAX_TIERS, type Tier, type TierColor, type TierDef } from "../domain/tiers";
import { db, type FlagRow, HISTORY_LIMIT, type HistoryEntry, type Placement, type Snapshot } from "./db";
import { askPersistentStorage } from "./persist";

let catalog = loadCatalog();

export function setCatalog(c: ReturnType<typeof loadCatalog>): void {
  catalog = c;
}

export function getCatalog(): ReturnType<typeof loadCatalog> {
  return catalog;
}

const tables = () => [db.placements, db.history, db.skipped, db.meta, db.tiers, db.ratings, db.flags];

function snapshotOf(t: Theme): Snapshot {
  return { song: t.song.title, anime: t.anime.titleFr ?? t.anime.title, thumb: t.thumb };
}

async function readQueue(): Promise<QueueState> {
  const row = await db.meta.get("queue");
  if (!row) throw new Error("queue state missing: call ensureCurrent() first");
  return row.value;
}

async function draw(state: QueueState): Promise<string | null> {
  const placements = await db.placements.toArray();
  return pickNext({
    themes: catalog.themes,
    placedIds: new Set(placements.map((p) => p.themeId)),
    skipped: await db.skipped.toArray(),
    rankedCount: placements.length,
    state,
  });
}

// Omit distributed over the union, so each kind keeps its own fields.
type NewEntry<E = HistoryEntry> = E extends HistoryEntry ? Omit<E, "id" | "at"> : never;

async function pushHistory(entry: NewEntry): Promise<void> {
  await db.history.add({ ...entry, at: Date.now() });
  const excess = (await db.history.count()) - HISTORY_LIMIT;
  if (excess > 0) {
    const keys = await db.history.orderBy("id").limit(excess).primaryKeys();
    await db.history.bulkDelete(keys);
  }
}

async function sortedTiers(): Promise<TierDef[]> {
  return (await db.tiers.toArray()).sort(byOrder);
}

async function assertTier(tier: Tier): Promise<void> {
  if (!(await db.tiers.get(tier))) throw new Error(`unknown tier: ${tier}`);
}

async function orderedKeys(tier: Tier, excluding: string): Promise<string[]> {
  const rows = await db.placements.where("tier").equals(tier).toArray();
  return rows
    .filter((p) => p.themeId !== excluding)
    .sort(byOrder)
    .map((p) => p.order);
}

function newSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] as number;
}

export function ensureCurrent(): Promise<string | null> {
  return db.transaction("rw", tables(), async () => {
    const { aliases, byId } = catalog;
    const stored = (await db.meta.get("queue"))?.value;
    let state: QueueState = stored ?? { seed: newSeed(), draws: 0, current: null, lastFranchise: null };
    let migrated = false;

    for (const p of await db.placements.toArray()) {
      const target = resolveId(p.themeId, aliases);
      if (target === p.themeId) continue;
      migrated = true;
      await db.placements.delete(p.themeId);
      if (!(await db.placements.get(target))) await db.placements.put({ ...p, themeId: target });
    }
    for (const s of await db.skipped.toArray()) {
      const target = resolveId(s.themeId, aliases);
      if (target === s.themeId) continue;
      migrated = true;
      await db.skipped.delete(s.themeId);
      if (!(await db.skipped.get(target))) await db.skipped.put({ ...s, themeId: target });
    }
    // Notes follow their opening; an id that already has its own keeps them. Undo does not touch notes.
    for (const r of await db.ratings.toArray()) {
      const target = resolveId(r.themeId, aliases);
      if (target === r.themeId) continue;
      await db.ratings.delete(r.themeId);
      if (!(await db.ratings.get(target))) await db.ratings.put({ ...r, themeId: target });
    }
    // « À revoir » marks too.
    for (const f of await db.flags.toArray()) {
      const target = resolveId(f.themeId, aliases);
      if (target === f.themeId) continue;
      await db.flags.delete(f.themeId);
      if (!(await db.flags.get(target))) await db.flags.put({ ...f, themeId: target });
    }
    if (state.current) {
      const target = resolveId(state.current, aliases);
      if (target !== state.current) {
        migrated = true;
        state = { ...state, current: target };
      }
    }
    // Undo across a catalog id change is not supported.
    if (migrated) await db.history.clear();

    const placed = state.current ? await db.placements.get(state.current) : undefined;
    if (state.current === null || placed || !byId.has(state.current)) {
      state = { ...state, current: await draw(state) };
    }
    if (!stored || JSON.stringify(stored) !== JSON.stringify(state)) {
      await db.meta.put({ key: "queue", value: state });
    }
    return state.current;
  });
}

/** Only the queue's current opening can be ranked or skipped: anything else is a stale action. */
function assertCurrent(queue: QueueState, themeId: string): void {
  if (queue.current !== themeId) throw new Error(`not the current theme: ${themeId}`);
}

/** Ranks the queue's current opening (throws for any other theme) and draws the next one. */
export function rank(themeId: string, tier: Tier, index?: number): Promise<void> {
  // A rank is a user gesture and real data worth keeping: ask once for persistent storage.
  void askPersistentStorage();
  return db.transaction("rw", tables(), async () => {
    await assertTier(tier);
    const queueBefore = await readQueue();
    assertCurrent(queueBefore, themeId);
    const before = (await db.placements.get(themeId)) ?? null;
    const skippedBefore = (await db.skipped.get(themeId)) ?? null;
    const theme = catalog.byId.get(themeId);
    const snapshot = theme ? snapshotOf(theme) : before?.snapshot;
    if (!snapshot) throw new Error(`cannot rank unknown theme: ${themeId}`);
    const keys = await orderedKeys(tier, themeId);
    const after: Placement = { themeId, tier, order: keyAt(keys, index ?? keys.length), snapshot };
    await db.placements.put(after);
    await db.skipped.delete(themeId);
    const next: QueueState = {
      ...queueBefore,
      lastFranchise: theme?.anime.franchise ?? queueBefore.lastFranchise,
      draws: queueBefore.draws + 1,
    };
    next.current = await draw(next);
    await db.meta.put({ key: "queue", value: next });
    await pushHistory({ kind: "rank", themeId, before, after, queueBefore, skippedBefore });
  });
}

/** Takes the « à revoir » mark off, for the history entry that will put it back. */
async function takeFlag(themeId: string): Promise<{ flag?: FlagRow }> {
  const flag = await db.flags.get(themeId);
  if (!flag) return {};
  await db.flags.delete(themeId);
  return { flag };
}

/**
 * Moves a ranked opening; resolves to false (nothing written) when it has no placement. `unflag`: its « à revoir »
 * mark goes with the move (undo puts it back).
 */
export function move(themeId: string, tier: Tier, index: number, unflag = false): Promise<boolean> {
  return db.transaction("rw", tables(), async () => {
    await assertTier(tier);
    const queueBefore = await readQueue();
    const before = await db.placements.get(themeId);
    if (!before) return false;
    const theme = catalog.byId.get(themeId);
    const keys = await orderedKeys(tier, themeId);
    const after: Placement = {
      themeId,
      tier,
      order: keyAt(keys, index),
      snapshot: theme ? snapshotOf(theme) : before.snapshot,
    };
    await db.placements.put(after);
    const flag = unflag ? await takeFlag(themeId) : {};
    await pushHistory({ kind: "move", themeId, before, after, queueBefore, skippedBefore: null, ...flag });
    return true;
  });
}

/** « Garder »: a marked opening stays where it is and loses its mark. False when not ranked or not marked. */
export function keep(themeId: string): Promise<boolean> {
  return db.transaction("rw", tables(), async () => {
    const queueBefore = await readQueue();
    const before = await db.placements.get(themeId);
    if (!before) return false;
    const { flag } = await takeFlag(themeId);
    if (!flag) return false;
    await pushHistory({
      kind: "move",
      themeId,
      before,
      after: before,
      queueBefore,
      skippedBefore: null,
      flag,
    });
    return true;
  });
}

/** Marks an opening « à revoir », or takes the mark off; resolves to whether it is marked now. */
export function toggleFlag(themeId: string): Promise<boolean> {
  return db.transaction("rw", db.flags, async () => {
    if (await db.flags.get(themeId)) {
      await db.flags.delete(themeId);
      return false;
    }
    await db.flags.put({ themeId, at: Date.now() });
    return true;
  });
}

/** Those of `ids` still to review: marked, ranked and in the catalogue (the others cannot be replayed). */
export async function reviewable(ids: readonly string[]): Promise<string[]> {
  const [flags, placed] = await Promise.all([
    db.flags.toCollection().primaryKeys(),
    db.placements.toCollection().primaryKeys(),
  ]);
  return ids.filter((id) => flags.includes(id) && placed.includes(id) && catalog.byId.has(id));
}

/** Skips the queue's current opening (throws for any other theme) and draws the next one. */
export function skip(themeId: string): Promise<void> {
  return db.transaction("rw", tables(), async () => {
    const queueBefore = await readQueue();
    assertCurrent(queueBefore, themeId);
    const skippedBefore = (await db.skipped.get(themeId)) ?? null;
    const entry: SkipEntry = { themeId, atRanked: await db.placements.count(), seq: queueBefore.draws };
    await db.skipped.put(entry);
    const next: QueueState = {
      ...queueBefore,
      lastFranchise: catalog.byId.get(themeId)?.anime.franchise ?? queueBefore.lastFranchise,
      draws: queueBefore.draws + 1,
    };
    next.current = await draw(next);
    await db.meta.put({ key: "queue", value: next });
    await pushHistory({ kind: "skip", themeId, before: null, after: null, queueBefore, skippedBefore });
  });
}

/**
 * Makes an unranked opening the current one. The opening that was playing goes back to the queue, not skipped: no
 * skip entry, no draw counted. A skipped opening loses its skip entry (undo restores it). Nothing is written when
 * it is already the current one, nor when it is refused (ranked, or out of the catalogue).
 */
export function playNow(themeId: string): Promise<"started" | "current" | "refused"> {
  return db.transaction("rw", tables(), async () => {
    const queueBefore = await readQueue();
    if (!catalog.byId.has(themeId) || (await db.placements.get(themeId))) return "refused";
    if (queueBefore.current === themeId) return "current";
    const skippedBefore = (await db.skipped.get(themeId)) ?? null;
    await db.skipped.delete(themeId);
    await db.meta.put({ key: "queue", value: { ...queueBefore, current: themeId } });
    await pushHistory({ kind: "play", themeId, before: null, after: null, queueBefore, skippedBefore });
    return "started";
  });
}

export function undo(): Promise<HistoryEntry | null> {
  return db.transaction("rw", tables(), async () => {
    const last = await db.history.orderBy("id").last();
    if (!last) return null;
    if (last.kind === "tier-delete") {
      const keys = (await sortedTiers()).map((t) => t.order);
      // A tier added or moved since may have taken the key: slot the restored tier right after it.
      const i = keys.indexOf(last.tier.order);
      const order = i === -1 ? last.tier.order : keyAt(keys, i + 1);
      await db.tiers.put({ ...last.tier, order });
      await db.placements.bulkPut(last.moved);
    } else {
      if (last.kind === "rank" || last.kind === "move") {
        if (last.before) await db.placements.put(last.before);
        else await db.placements.delete(last.themeId);
      }
      if (last.flag) await db.flags.put(last.flag);
      if (last.kind !== "move") {
        if (last.skippedBefore) await db.skipped.put(last.skippedBefore);
        else await db.skipped.delete(last.themeId);
      }
      await db.meta.put({ key: "queue", value: last.queueBefore });
    }
    await db.history.delete(last.id as number);
    return last;
  });
}

// --- Tiers: add, rename, recolor and reorder are direct edits; only a deletion is undoable. ----------------

function validLabel(label: string): string {
  const clean = cleanLabel(label);
  if (clean === null) throw new Error(`invalid tier label: "${label}"`);
  return clean;
}

function validColor(color: TierColor): TierColor {
  if (!isTierColor(color)) throw new Error(`invalid tier colour: "${color}"`);
  return color;
}

function newTierId(): string {
  return `t-${crypto.getRandomValues(new Uint32Array(2)).join("-")}`;
}

/** Appends a tier; resolves to its id. Refused past MAX_TIERS. */
export async function addTier(label: string, color: TierColor): Promise<string> {
  const clean = validLabel(label);
  validColor(color);
  return db.transaction("rw", db.tiers, async () => {
    const tiers = await sortedTiers();
    if (tiers.length >= MAX_TIERS) throw new Error(`at most ${MAX_TIERS} tiers`);
    const id = newTierId();
    const order = keyAt(
      tiers.map((t) => t.order),
      tiers.length,
    );
    await db.tiers.add({ id, label: clean, color, order });
    return id;
  });
}

/** Renames a tier: 1 to 12 graphemes once trimmed. */
export async function renameTier(id: Tier, label: string): Promise<void> {
  const clean = validLabel(label);
  if ((await db.tiers.update(id, { label: clean })) === 0) throw new Error(`unknown tier: ${id}`);
}

export async function recolorTier(id: Tier, color: TierColor): Promise<void> {
  if ((await db.tiers.update(id, { color: validColor(color) })) === 0) throw new Error(`unknown tier: ${id}`);
}

/** Moves a tier to `index` among the others. */
export function moveTier(id: Tier, index: number): Promise<void> {
  return db.transaction("rw", db.tiers, async () => {
    const tiers = await sortedTiers();
    if (!tiers.some((t) => t.id === id)) throw new Error(`unknown tier: ${id}`);
    const others = tiers.filter((t) => t.id !== id).map((t) => t.order);
    await db.tiers.update(id, { order: keyAt(others, index) });
  });
}

/**
 * Deletes a tier; its tiles go to the end of the next tier (the previous one if it was the last), in order.
 * Refused when it is the only tier. Undoable: the history keeps the tier and its placements as they were.
 */
export function deleteTier(id: Tier): Promise<void> {
  return db.transaction("rw", tables(), async () => {
    const tiers = await sortedTiers();
    const i = tiers.findIndex((t) => t.id === id);
    const tier = tiers[i];
    if (!tier) throw new Error(`unknown tier: ${id}`);
    const target = tiers[i + 1] ?? tiers[i - 1];
    if (!target) throw new Error("cannot delete the only tier");
    const moved = (await db.placements.where("tier").equals(id).toArray()).sort(byOrder);
    const keys = await orderedKeys(target.id, "");
    const after = moved.map((p) => {
      const order = keyAt(keys, keys.length);
      keys.push(order);
      return { ...p, tier: target.id, order };
    });
    await db.placements.bulkPut(after);
    await db.tiers.delete(id);
    await pushHistory({ kind: "tier-delete", tier, moved });
  });
}
