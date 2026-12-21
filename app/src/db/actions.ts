import { loadCatalog, resolveId } from "../catalog/catalog";
import { poolFilter } from "../catalog/pool";
import type { Theme } from "../catalog/types";
import { byOrder, keyAt } from "../domain/order";
import { pickNext, type QueueState, type SkipEntry } from "../domain/queue";
import { cleanLabel, isTierColor, MAX_TIERS, type Tier, type TierColor, type TierDef } from "../domain/tiers";
import { readSettings } from "../settings/settings";
import {
  db,
  type FlagRow,
  HISTORY_LIMIT,
  type HistoryEntry,
  type Placement,
  type PlacementEntry,
  type Snapshot,
} from "./db";
import { readDuel, writeDuel } from "./duelRows";
import { alignJournal, migrateJournal, type NewRow, record, spotOf, stamp } from "./journal";
import { askPersistentStorage } from "./persist";
import { type RedoEntry, readRedo, redoIds, writeRedo } from "./redo";

let catalog = loadCatalog();

export function setCatalog(c: ReturnType<typeof loadCatalog>): void {
  catalog = c;
}

export function getCatalog(): ReturnType<typeof loadCatalog> {
  return catalog;
}

const tables = () => [
  db.placements,
  db.settings,
  db.history,
  db.skipped,
  db.meta,
  db.tiers,
  db.ratings,
  db.journal,
  db.flags,
  db.reports,
];

export function snapshotOf(t: Theme): Snapshot {
  return { song: t.song.title, anime: t.anime.titleFr ?? t.anime.title, thumb: t.thumb };
}

async function readQueue(): Promise<QueueState> {
  const row = await db.meta.get("queue");
  if (!row) throw new Error("queue state missing: call ensureCurrent() first");
  return row.value;
}

/** The openings the queue may draw: the setting « Séries non vues » leaves some out. */
export async function queueThemes(): Promise<Theme[]> {
  const { unseen } = readSettings(await db.settings.toArray());
  return catalog.themes.filter(poolFilter(catalog.themes, unseen));
}

async function draw(state: QueueState): Promise<string | null> {
  const placements = await db.placements.toArray();
  return pickNext({
    themes: await queueThemes(),
    placedIds: new Set(placements.map((p) => p.themeId)),
    skipped: await db.skipped.toArray(),
    rankedCount: placements.length,
    state,
  });
}

// Omit distributed over the union, so each kind keeps its own fields.
type NewEntry<E = HistoryEntry> = E extends HistoryEntry ? Omit<E, "id" | "at"> : never;

/**
 * Every undoable action ends here: whatever had been undone before it cannot be redone any more. The oldest entries go
 * past HISTORY_LIMIT. Resolves to the id of the new one.
 */
export async function pushHistory(entry: NewEntry): Promise<number> {
  await writeRedo([]);
  const id = await db.history.add({ ...entry, at: Date.now() });
  const excess = (await db.history.count()) - HISTORY_LIMIT;
  if (excess > 0) {
    const keys = await db.history.orderBy("id").limit(excess).primaryKeys();
    await db.history.bulkDelete(keys);
  }
  return id as number;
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
    if (await migrateJournal(aliases)) await alignJournal(aliases);
    // « À revoir » marks too.
    for (const f of await db.flags.toArray()) {
      const target = resolveId(f.themeId, aliases);
      if (target === f.themeId) continue;
      await db.flags.delete(f.themeId);
      if (!(await db.flags.get(target))) await db.flags.put({ ...f, themeId: target });
    }
    // Reports too; on a collision the latest one stays.
    for (const r of await db.reports.toArray()) {
      const target = resolveId(r.themeId, aliases);
      if (target === r.themeId) continue;
      await db.reports.delete([r.themeId, r.type]);
      const own = await db.reports.get([target, r.type]);
      if (!own || own.at < r.at) await db.reports.put({ ...r, themeId: target });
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
    // Nor is redo, whose openings may be nowhere else (undone, so neither placed nor skipped).
    if (migrated || redoIds(await readRedo()).some((id) => resolveId(id, aliases) !== id))
      await writeRedo([]);

    const placed = state.current ? await db.placements.get(state.current) : undefined;
    const left = state.current !== null && !(await queueThemes()).some((t) => t.id === state.current);
    if (state.current === null || placed || !byId.has(state.current) || left) {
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

/**
 * Ranks the queue's current opening and draws the next one. Any other theme throws, unless `anywhere` (ranked from
 * the Liste, must not be ranked yet): the queue then stays as it is.
 */
export function rank(themeId: string, tier: Tier, index?: number, anywhere = false): Promise<void> {
  // A rank is a user gesture and real data worth keeping: ask once for persistent storage.
  void askPersistentStorage();
  return db.transaction("rw", tables(), async () => {
    await assertTier(tier);
    const queueBefore = await readQueue();
    const before = (await db.placements.get(themeId)) ?? null;
    const aside = anywhere && !before && queueBefore.current !== themeId;
    if (!aside) assertCurrent(queueBefore, themeId);
    const skippedBefore = (await db.skipped.get(themeId)) ?? null;
    const theme = catalog.byId.get(themeId);
    const snapshot = theme ? snapshotOf(theme) : before?.snapshot;
    if (!snapshot) throw new Error(`cannot rank unknown theme: ${themeId}`);
    const keys = await orderedKeys(tier, themeId);
    const { action, at } = await stamp();
    const order = keyAt(keys, index ?? keys.length);
    const after: Placement = { themeId, tier, order, snapshot, placedAt: at };
    await db.placements.put(after);
    await db.skipped.delete(themeId);
    if (!aside) {
      const next: QueueState = {
        ...queueBefore,
        lastFranchise: theme?.anime.franchise ?? queueBefore.lastFranchise,
        draws: queueBefore.draws + 1,
      };
      next.current = await draw(next);
      await db.meta.put({ key: "queue", value: next });
    }
    await pushHistory({ kind: "rank", themeId, before, after, queueBefore, skippedBefore, action });
    await record({ action, at }, [{ kind: "rank", themeId, from: spotOf(before), to: spotOf(after) }]);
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
    const { action, at } = await stamp();
    const after: Placement = {
      ...before,
      tier,
      order: keyAt(keys, index),
      snapshot: theme ? snapshotOf(theme) : before.snapshot,
    };
    // Reordering inside a tier is not ranking again: the date (or its absence) stays.
    if (tier !== before.tier) after.placedAt = at;
    await db.placements.put(after);
    const flag = unflag ? await takeFlag(themeId) : {};
    await pushHistory({
      kind: "move",
      themeId,
      before,
      after,
      queueBefore,
      skippedBefore: null,
      action,
      ...flag,
    });
    await record({ action, at }, [{ kind: "move", themeId, from: spotOf(before), to: spotOf(after) }]);
    return true;
  });
}

/** Takes `themeId` out of the tier list; the game, waiting with nothing left to rank, goes on with it. */
async function takeOut(themeId: string): Promise<void> {
  await db.placements.delete(themeId);
  const queue = await readQueue();
  if (queue.current === null)
    await db.meta.put({ key: "queue", value: { ...queue, current: await draw(queue) } });
}

/**
 * « Retirer du classement »: the opening goes back among those to rank, its « à revoir » mark goes, its notes stay. For
 * the history and the journal, a move to nowhere. False when it is not ranked.
 */
export function unrank(themeId: string): Promise<boolean> {
  return db.transaction("rw", tables(), async () => {
    const queueBefore = await readQueue();
    const before = await db.placements.get(themeId);
    if (!before) return false;
    await takeOut(themeId);
    const flag = await takeFlag(themeId);
    const { action, at } = await stamp();
    await pushHistory({
      kind: "move",
      themeId,
      before,
      after: null,
      queueBefore,
      skippedBefore: null,
      action,
      ...flag,
    });
    await record({ action, at }, [{ kind: "move", themeId, from: spotOf(before), to: null }]);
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
    const { action, at } = await stamp();
    await pushHistory({
      kind: "skip",
      themeId,
      before: null,
      after: null,
      queueBefore,
      skippedBefore,
      action,
    });
    await record({ action, at }, [{ kind: "skip", themeId, from: null, to: null }]);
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

/** « Garder » and « play now » change no place: the journal knows nothing of them, nor of their undo. */
function isOffJournal(e: HistoryEntry): boolean {
  return (
    e.kind === "play" ||
    (e.kind === "move" &&
      e.flag !== undefined &&
      e.before?.tier === e.after?.tier &&
      e.before?.order === e.after?.order)
  );
}

export function undo(): Promise<HistoryEntry | null> {
  return db.transaction("rw", tables(), async () => {
    const last = await db.history.orderBy("id").last();
    if (!last) return null;
    const undone = { kind: "undo" as const, ...(last.action === undefined ? {} : { undoes: last.action }) };
    const held = last.kind === "tier-delete" ? last.moved : last.kind === "duel" ? last.before : null;
    const ids = held ? held.map((p) => p.themeId) : [(last as PlacementEntry).themeId];
    const before = await db.placements.bulkGet(ids);
    const redoable: RedoEntry = {
      entry: last,
      placements: before.filter((p) => p !== undefined),
      skipped: "themeId" in last ? ((await db.skipped.get(last.themeId)) ?? null) : null,
      queue: "themeId" in last && last.kind !== "move" ? await readQueue() : null,
      ...(last.kind === "duel" ? { duel: await readDuel(last.tier) } : {}),
    };
    const rows: NewRow[] = [];
    if (last.kind === "tier-delete") {
      const keys = (await sortedTiers()).map((t) => t.order);
      // A tier added or moved since may have taken the key: slot the restored tier right after it.
      const i = keys.indexOf(last.tier.order);
      const order = i === -1 ? last.tier.order : keyAt(keys, i + 1);
      const tier = { ...last.tier, order };
      await db.tiers.put(tier);
      rows.push({ ...undone, tier });
      await db.placements.bulkPut(last.moved);
    } else if (last.kind === "duel") {
      await db.placements.bulkPut(last.before);
      await writeDuel(last.tier, last.duelBefore);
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
    const after = await db.placements.bulkGet(ids);
    ids.forEach((themeId, i) => {
      // A duel keeps the openings it did not move.
      if (last.kind === "duel" && before[i]?.order === after[i]?.order) return;
      rows.push({ ...undone, themeId, from: spotOf(before[i]), to: spotOf(after[i]) });
    });
    if (!isOffJournal(last)) await record(await stamp(), rows);
    await db.history.delete(last.id as number);
    await writeRedo([...(await readRedo()), redoable]);
    return last;
  });
}

/** The journal's rows of a tier put in another order: only the openings that changed place. */
export function reorderRows(before: readonly Placement[], after: readonly Placement[]): NewRow[] {
  const was = new Map(before.map((p) => [p.themeId, p]));
  return after
    .filter((p) => was.get(p.themeId)?.order !== p.order)
    .map((p) => ({
      kind: "move",
      themeId: p.themeId,
      from: spotOf(was.get(p.themeId)),
      to: spotOf(p),
    }));
}

/** Whether the tier list is still as the undo of that action left it (tiers renamed, reordered or added aside). */
async function canRedo({ entry, placements }: RedoEntry): Promise<boolean> {
  const tiers = new Set(await db.tiers.toCollection().primaryKeys());
  if (!placements.every((p) => tiers.has(p.tier))) return false;
  if (entry.kind === "tier-delete") {
    const held = new Set(await db.placements.where("tier").equals(entry.tier.id).primaryKeys());
    return (
      tiers.has(entry.tier.id) &&
      tiers.size > 1 &&
      held.size === placements.length &&
      placements.every((p) => held.has(p.themeId))
    );
  }
  if (entry.kind === "duel") {
    const now = await db.placements.bulkGet(entry.before.map((p) => p.themeId));
    return entry.before.every((p, i) => now[i]?.tier === p.tier && now[i]?.order === p.order);
  }
  if (entry.kind === "move") {
    const now = await db.placements.get(entry.themeId);
    if (isOffJournal(entry) && !(await db.flags.get(entry.themeId))) return false;
    return now?.tier === entry.before?.tier && now?.order === entry.before?.order;
  }
  const { current } = await readQueue();
  if (current === entry.themeId && entry.kind !== "play") return true;
  if (entry.kind === "skip") return false;
  // « Play now », or ranked from the Liste: that opening was not the current one.
  const free = !(await db.placements.get(entry.themeId));
  return current === entry.queueBefore.current && free && catalog.byId.has(entry.themeId);
}

/**
 * Plays the last undone action again: same placements, same next opening. A new gesture for the journal and for the
 * history, so it can be undone in turn. Resolves to null when there is nothing (left) to redo.
 */
export function redo(): Promise<HistoryEntry | null> {
  return db.transaction("rw", tables(), async () => {
    const stack = await readRedo();
    const top = stack.pop();
    if (!top) return null;
    if (!(await canRedo(top))) {
      await writeRedo([]);
      return null;
    }
    const { entry, placements, skipped, queue } = top;
    if (entry.kind === "tier-delete") {
      const tiers = await sortedTiers();
      const i = tiers.findIndex((t) => t.id === entry.tier.id);
      const into = placements[0]?.tier ?? (tiers[i + 1] ?? (tiers[i - 1] as TierDef)).id;
      await removeTier(tiers[i] as TierDef, into, placements);
    } else if (entry.kind === "duel") {
      const { tier } = entry;
      const duelBefore = await readDuel(tier);
      const before = (await db.placements.bulkGet(placements.map((p) => p.themeId))).filter(
        (p) => p !== undefined,
      );
      await db.placements.bulkPut(placements);
      await writeDuel(tier, top.duel ?? null);
      const { action, at } = await stamp();
      await pushHistory({ kind: "duel", tier, before, duelBefore, action });
      await record({ action, at }, reorderRows(before, placements));
    } else {
      const { themeId, kind } = entry;
      const before = await db.placements.get(themeId);
      await db.placements.bulkPut(placements);
      const queueBefore = await readQueue();
      if (kind === "move" && entry.after === null) await takeOut(themeId);
      if (queue) {
        if (skipped) await db.skipped.put(skipped);
        else await db.skipped.delete(themeId);
        // The next opening is the one already drawn; only one that left the catalog (or a new wave) is drawn again.
        const known = queue.current !== null && catalog.byId.has(queue.current);
        const current = known ? queue.current : await draw(queue);
        await db.meta.put({ key: "queue", value: { ...queue, current } });
      }
      const { id: _, at: __, flag: marked, ...again } = entry;
      // The mark it had taken off goes again.
      const flag = marked ? await takeFlag(themeId) : {};
      if (kind === "play" || isOffJournal(entry)) {
        await pushHistory({ ...again, ...flag, queueBefore });
      } else {
        const { action, at } = await stamp();
        await pushHistory({ ...again, ...flag, queueBefore, action });
        await record({ action, at }, [
          { kind, themeId, from: kind === "skip" ? null : spotOf(before), to: spotOf(entry.after) },
        ]);
      }
    }
    await writeRedo(stack);
    return entry;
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
    await removeTier(tier, target.id, after);
  });
}

/** Deletes `tier` once its openings are placed as in `after`: shared by the deletion and its redo. */
async function removeTier(tier: TierDef, into: Tier, after: Placement[]): Promise<void> {
  const moved = (await db.placements.where("tier").equals(tier.id).toArray()).sort(byOrder);
  const to = new Map(after.map((p) => [p.themeId, p]));
  await db.placements.bulkPut(after);
  await db.tiers.delete(tier.id);
  const { action, at } = await stamp();
  await pushHistory({ kind: "tier-delete", tier, moved, action });
  await record({ action, at }, [
    { kind: "tier-delete", tier, into },
    ...moved.map((p) => ({
      kind: "tier-delete" as const,
      themeId: p.themeId,
      from: spotOf(p),
      to: spotOf(to.get(p.themeId)),
    })),
  ]);
}
