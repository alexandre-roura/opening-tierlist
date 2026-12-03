import { loadCatalog, resolveId } from "../catalog/catalog";
import type { Theme } from "../catalog/types";
import { keyAt } from "../domain/order";
import { pickNext, type QueueState, type SkipEntry } from "../domain/queue";
import type { Tier } from "../domain/tiers";
import { db, HISTORY_LIMIT, type HistoryEntry, type Placement, type Snapshot } from "./db";

let catalog = loadCatalog();

export function setCatalog(c: ReturnType<typeof loadCatalog>): void {
  catalog = c;
}

export function getCatalog(): ReturnType<typeof loadCatalog> {
  return catalog;
}

const tables = () => [db.placements, db.history, db.skipped, db.meta];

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

async function pushHistory(entry: Omit<HistoryEntry, "id" | "at">): Promise<void> {
  await db.history.add({ ...entry, at: Date.now() });
  const excess = (await db.history.count()) - HISTORY_LIMIT;
  if (excess > 0) {
    const keys = await db.history.orderBy("id").limit(excess).primaryKeys();
    await db.history.bulkDelete(keys);
  }
}

async function orderedKeys(tier: Tier, excluding: string): Promise<string[]> {
  const rows = await db.placements.where("tier").equals(tier).toArray();
  return rows
    .filter((p) => p.themeId !== excluding)
    .map((p) => p.order)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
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

export function rank(themeId: string, tier: Tier, index?: number): Promise<void> {
  return db.transaction("rw", tables(), async () => {
    const queueBefore = await readQueue();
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

export function move(themeId: string, tier: Tier, index: number): Promise<void> {
  return db.transaction("rw", tables(), async () => {
    const queueBefore = await readQueue();
    const before = await db.placements.get(themeId);
    if (!before) return;
    const theme = catalog.byId.get(themeId);
    const keys = await orderedKeys(tier, themeId);
    const after: Placement = {
      themeId,
      tier,
      order: keyAt(keys, index),
      snapshot: theme ? snapshotOf(theme) : before.snapshot,
    };
    await db.placements.put(after);
    await pushHistory({ kind: "move", themeId, before, after, queueBefore, skippedBefore: null });
  });
}

export function skip(themeId: string): Promise<void> {
  return db.transaction("rw", tables(), async () => {
    const queueBefore = await readQueue();
    const skippedBefore = (await db.skipped.get(themeId)) ?? null;
    const entry: SkipEntry = { themeId, atRanked: await db.placements.count() };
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

export function undo(): Promise<HistoryEntry | null> {
  return db.transaction("rw", tables(), async () => {
    const last = await db.history.orderBy("id").last();
    if (!last) return null;
    if (last.kind !== "skip") {
      if (last.before) await db.placements.put(last.before);
      else await db.placements.delete(last.themeId);
    }
    if (last.kind !== "move") {
      if (last.skippedBefore) await db.skipped.put(last.skippedBefore);
      else await db.skipped.delete(last.themeId);
    }
    await db.meta.put({ key: "queue", value: last.queueBefore });
    await db.history.delete(last.id as number);
    return last;
  });
}
