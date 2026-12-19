import { isDuelState } from "../domain/duel";
import type { QueueState, SkipEntry } from "../domain/queue";
import { isScores } from "../domain/rating";
import { isTierColor, MAX_TIERS, type TierDef } from "../domain/tiers";
import {
  db,
  type HighlightOverride,
  type HistoryEntry,
  type Placement,
  type RatingRow,
  type SettingRow,
} from "./db";
import { allDuels, type DuelRow, isDuelRow, putDuels } from "./duelRows";

export const BACKUP_SCHEMA = 1;

export type Backup = {
  app: "opening-tierlist";
  schemaVersion: 1;
  exportedAt: string;
  tiers: TierDef[];
  placements: Placement[];
  history: HistoryEntry[];
  skipped: SkipEntry[];
  queue: QueueState | null;
  settings: SettingRow[];
  highlightOverrides: HighlightOverride[];
  /** Optional: backups made before the ratings existed have none. */
  ratings?: RatingRow[];
  /** Optional: the tiers' duels under way, or done. */
  duels?: DuelRow[];
};

const ALL_TABLES = () => [
  db.tiers,
  db.placements,
  db.history,
  db.skipped,
  db.meta,
  db.settings,
  db.highlightOverrides,
  db.ratings,
];

/** Every table, read in one transaction. */
export function exportBackup(now = new Date()): Promise<Backup> {
  return db.transaction("r", ALL_TABLES(), async () => ({
    app: "opening-tierlist" as const,
    schemaVersion: BACKUP_SCHEMA as 1,
    exportedAt: now.toISOString(),
    tiers: await db.tiers.toArray(),
    placements: await db.placements.toArray(),
    history: await db.history.toArray(),
    skipped: await db.skipped.toArray(),
    queue: (await db.meta.get("queue"))?.value ?? null,
    settings: await db.settings.toArray(),
    highlightOverrides: await db.highlightOverrides.toArray(),
    ratings: await db.ratings.toArray(),
    duels: await allDuels(),
  }));
}

/** `opening-tierlist-YYYY-MM-DD.json`, local date. */
export function backupFileName(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `opening-tierlist-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";

function isTier(v: unknown): v is TierDef {
  return (
    isObj(v) && isStr(v.id) && isStr(v.label) && isStr(v.order) && isStr(v.color) && isTierColor(v.color)
  );
}

function isPlacement(v: unknown, tierIds: Set<string>): v is Placement {
  if (!isObj(v) || !isStr(v.themeId) || !isStr(v.tier) || !isStr(v.order) || !tierIds.has(v.tier))
    return false;
  const s = v.snapshot;
  return isObj(s) && isStr(s.song) && isStr(s.anime) && isStr(s.thumb);
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isStrOrNull = (v: unknown) => v === null || isStr(v);

function isQueue(v: unknown): v is QueueState {
  return (
    isObj(v) && isNum(v.seed) && isNum(v.draws) && isStrOrNull(v.current) && isStrOrNull(v.lastFranchise)
  );
}

/** A placement's shape, whatever its tier (a history entry may name a tier deleted since). */
function isPlacementShape(v: unknown): v is Placement {
  return isObj(v) && isStr(v.tier) && isPlacement(v, new Set([v.tier]));
}

function isSkip(v: unknown): v is SkipEntry {
  return isObj(v) && isStr(v.themeId) && isNum(v.atRanked);
}

const isSetting = (v: unknown): v is SettingRow => isObj(v) && isStr(v.key);
const isOverride = (v: unknown): v is HighlightOverride => isObj(v) && isStr(v.themeId) && isNum(v.start);
const isRating = (v: unknown): v is RatingRow => isObj(v) && isStr(v.themeId) && isScores(v.scores);

/** What `undo()` reads of an entry. */
function isHistory(v: unknown): v is HistoryEntry {
  if (!isObj(v) || (v.id !== undefined && !isNum(v.id))) return false;
  if (v.kind === "tier-delete") {
    return isTier(v.tier) && Array.isArray(v.moved) && v.moved.every(isPlacementShape);
  }
  if (v.kind === "duel") {
    return (
      isStr(v.tier) &&
      Array.isArray(v.before) &&
      v.before.every(isPlacementShape) &&
      (v.duelBefore === null || isDuelState(v.duelBefore))
    );
  }
  const placementOrNull = (p: unknown) => p === null || isPlacementShape(p);
  return (
    (v.kind === "rank" || v.kind === "move" || v.kind === "skip") &&
    isStr(v.themeId) &&
    placementOrNull(v.before) &&
    placementOrNull(v.after) &&
    isQueue(v.queueBefore) &&
    (v.skippedBefore === null || isSkip(v.skippedBefore))
  );
}

/** The backup in `text`, or null when it is not one this app can restore. */
export function parseBackup(text: string): Backup | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObj(data) || data.app !== "opening-tierlist" || data.schemaVersion !== BACKUP_SCHEMA) return null;
  const { tiers, placements, history, skipped, settings, highlightOverrides } = data;
  if (![tiers, placements, history, skipped, settings, highlightOverrides].every(Array.isArray)) return null;
  if (data.queue !== null && !isQueue(data.queue)) return null;
  const tierList = tiers as unknown[];
  if (tierList.length === 0 || tierList.length > MAX_TIERS || !tierList.every(isTier)) return null;
  const ids = new Set(tierList.map((t) => t.id));
  if (!(placements as unknown[]).every((p) => isPlacement(p, ids))) return null;
  if (!(history as unknown[]).every(isHistory)) return null;
  if (!(skipped as unknown[]).every(isSkip)) return null;
  if (!(settings as unknown[]).every(isSetting)) return null;
  if (!(highlightOverrides as unknown[]).every(isOverride)) return null;
  const { ratings } = data;
  if (ratings !== undefined && !(Array.isArray(ratings) && ratings.every(isRating))) return null;
  const { duels } = data;
  if (duels !== undefined && !(Array.isArray(duels) && duels.every(isDuelRow))) return null;
  return data as Backup;
}

/**
 * Replaces every table with the backup's rows, in one transaction. A backup made before the notes existed (no
 * `ratings` field) leaves the current notes as they are; likewise for the duels.
 */
export function restoreBackup(b: Backup): Promise<void> {
  return db.transaction("rw", ALL_TABLES(), async () => {
    const replaced = b.ratings === undefined ? ALL_TABLES().filter((t) => t !== db.ratings) : ALL_TABLES();
    const duels = b.duels ?? (await allDuels());
    await Promise.all(replaced.map((t) => t.clear()));
    await db.tiers.bulkPut(b.tiers);
    await db.placements.bulkPut(b.placements);
    await db.history.bulkPut(b.history);
    await db.skipped.bulkPut(b.skipped);
    if (b.queue !== null) await db.meta.put({ key: "queue", value: b.queue });
    await db.settings.bulkPut(b.settings);
    await db.highlightOverrides.bulkPut(b.highlightOverrides);
    if (b.ratings !== undefined) await db.ratings.bulkPut(b.ratings);
    await putDuels(duels);
  });
}

/**
 * Puts back only the progress of `b` (placements, history, skipped openings, queue): the « Annuler » of a wipe, so
 * settings, tiers and highlight overrides changed meanwhile stay. A tier its placements need, deleted meanwhile,
 * comes back from `b`.
 */
export function restoreProgress(b: Backup): Promise<void> {
  return db.transaction("rw", ALL_TABLES(), async () => {
    await Promise.all([db.placements.clear(), db.history.clear(), db.skipped.clear(), db.meta.clear()]);
    const present = new Set(await db.tiers.toCollection().primaryKeys());
    const needed = new Set(b.placements.map((p) => p.tier));
    await db.tiers.bulkPut(b.tiers.filter((t) => needed.has(t.id) && !present.has(t.id)));
    await db.placements.bulkPut(b.placements);
    await db.history.bulkPut(b.history);
    await db.skipped.bulkPut(b.skipped);
    if (b.queue !== null) await db.meta.put({ key: "queue", value: b.queue });
    await putDuels(b.duels ?? []);
  });
}

/**
 * Clears the tier list and the progress: placements, history, skipped openings, queue. Tiers, settings, highlight
 * overrides and ratings stay. Snapshot and clearing share one transaction; resolves to the state before, for « Annuler ».
 */
export function wipeProgress(): Promise<Backup> {
  return db.transaction("rw", ALL_TABLES(), async () => {
    const before = await exportBackup();
    await Promise.all([db.placements.clear(), db.history.clear(), db.skipped.clear(), db.meta.clear()]);
    return before;
  });
}

/** Replaces every table with the backup's rows; snapshot and replacing share one transaction. Resolves to the state before. */
export function replaceWithBackup(b: Backup): Promise<Backup> {
  return db.transaction("rw", ALL_TABLES(), async () => {
    const before = await exportBackup();
    await restoreBackup(b);
    return before;
  });
}
