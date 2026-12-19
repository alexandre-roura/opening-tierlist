import { isDuelState } from "../domain/duel";
import type { JournalRow, ThemeRow } from "../domain/journal";
import type { QueueState, SkipEntry } from "../domain/queue";
import { isScores } from "../domain/rating";
import { isTierColor, MAX_TIERS, type TierDef } from "../domain/tiers";
import { getCatalog } from "./actions";
import {
  db,
  type FlagRow,
  type HighlightOverride,
  type HistoryEntry,
  type Placement,
  type RatingRow,
  REPORT_TYPES,
  type Report,
  type SettingRow,
} from "./db";
import { allDuels, type DuelRow, isDuelRow, putDuels } from "./duelRows";
import { alignJournal, migrateJournal } from "./journal";
import { type RedoEntry, readRedo, writeRedo } from "./redo";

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
  /** Optional, like the ratings. */
  journal?: JournalRow[];
  /** « À revoir » marks. Optional, for the same reason. */
  flags?: FlagRow[];
  /** Optional too. */
  reports?: Report[];
  /** Optional: the tiers' duels under way, or done. */
  duels?: DuelRow[];
};

/** The state before a wipe or an import, for « Annuler ». What can be redone is in it, never in a file. */
export type Before = Backup & { redo: RedoEntry[] };

export async function readBefore(): Promise<Before> {
  return { ...(await exportBackup()), redo: await readRedo() };
}

const ALL_TABLES = () => [
  db.tiers,
  db.placements,
  db.history,
  db.skipped,
  db.meta,
  db.settings,
  db.highlightOverrides,
  db.ratings,
  db.journal,
  db.flags,
  db.reports,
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
    journal: await db.journal.toArray(),
    flags: await db.flags.toArray(),
    reports: await db.reports.toArray(),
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

/** A date `Date` can hold: anything beyond would break its display. */
const isDate = (v: unknown): v is number => isNum(v) && v >= 0 && v <= 8.64e15;

function isPlacement(v: unknown, tierIds: Set<string>): v is Placement {
  if (!isObj(v) || !isStr(v.themeId) || !isStr(v.tier) || !isStr(v.order) || !tierIds.has(v.tier))
    return false;
  if (v.placedAt !== undefined && !isDate(v.placedAt)) return false;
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
const isFlag = (v: unknown): v is FlagRow => isObj(v) && isStr(v.themeId) && isNum(v.at);

const isReport = (v: unknown): v is Report =>
  isObj(v) &&
  isStr(v.themeId) &&
  REPORT_TYPES.some((t) => t === v.type) &&
  isNum(v.at) &&
  typeof v.auto === "boolean" &&
  (v.source === undefined || isStr(v.source));

/** What `undo()` reads of an entry. */
function isHistory(v: unknown): v is HistoryEntry {
  if (!isObj(v) || (v.id !== undefined && !isNum(v.id))) return false;
  if (v.action !== undefined && !isStr(v.action)) return false;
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
    (v.kind === "rank" || v.kind === "move" || v.kind === "skip" || v.kind === "play") &&
    isStr(v.themeId) &&
    placementOrNull(v.before) &&
    placementOrNull(v.after) &&
    isQueue(v.queueBefore) &&
    (v.skippedBefore === null || isSkip(v.skippedBefore)) &&
    (v.flag === undefined || isFlag(v.flag))
  );
}

const isSpotOrNull = (v: unknown) =>
  v === null ||
  (isObj(v) && isStr(v.tier) && isStr(v.order) && (v.placedAt === undefined || isDate(v.placedAt)));

const THEME_KINDS: unknown[] = [
  "rank",
  "move",
  "skip",
  "tier-delete",
  "undo",
  "align",
] satisfies ThemeRow["kind"][];

function isJournalRow(v: unknown): v is JournalRow {
  if (!isObj(v) || !isStr(v.id) || !isStr(v.action) || !isDate(v.at)) return false;
  if (v.undoes !== undefined && !isStr(v.undoes)) return false;
  if (v.themeId !== undefined) {
    return isStr(v.themeId) && THEME_KINDS.includes(v.kind) && isSpotOrNull(v.from) && isSpotOrNull(v.to);
  }
  return (
    (v.kind === "tier-delete" || v.kind === "undo") &&
    isTier(v.tier) &&
    (v.into === undefined || isStr(v.into))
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
  const { ratings, journal, flags, reports, duels } = data;
  if (ratings !== undefined && !(Array.isArray(ratings) && ratings.every(isRating))) return null;
  if (journal !== undefined && !(Array.isArray(journal) && journal.every(isJournalRow))) return null;
  if (flags !== undefined && !(Array.isArray(flags) && flags.every(isFlag))) return null;
  if (reports !== undefined && !(Array.isArray(reports) && reports.every(isReport))) return null;
  if (duels !== undefined && !(Array.isArray(duels) && duels.every(isDuelRow))) return null;
  return data as Backup;
}

/**
 * Replaces every table with the backup's rows, in one transaction. A backup made before the notes, the « à revoir »
 * marks, the reports or the duels existed (no `ratings`, `flags`, `reports` or `duels` field) leaves the current ones as
 * they are; one made before the journal keeps the current rows, brought in line with the placements it puts back.
 * Nothing is left to redo, unless `redo` brings it back.
 */
export function restoreBackup(b: Backup, redo: RedoEntry[] = []): Promise<void> {
  return db.transaction("rw", ALL_TABLES(), async () => {
    const replaced = ALL_TABLES().filter(
      (t) =>
        !(t === db.ratings && b.ratings === undefined) &&
        !(t === db.journal && b.journal === undefined) &&
        !(t === db.flags && b.flags === undefined) &&
        !(t === db.reports && b.reports === undefined),
    );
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
    if (b.reports !== undefined) await db.reports.bulkPut(b.reports);
    if (b.flags !== undefined) await db.flags.bulkPut(b.flags);
    if (b.journal !== undefined) await db.journal.bulkPut(b.journal);
    else {
      const { aliases } = getCatalog();
      await migrateJournal(aliases);
      await alignJournal(aliases);
    }
    await writeRedo(redo);
  });
}

/** The journal tells the story of the tier list on screen: it goes, and comes back, with it. */
async function clearProgress(): Promise<void> {
  await Promise.all(
    [db.placements, db.history, db.skipped, db.meta, db.journal, db.flags].map((t) => t.clear()),
  );
}

/**
 * Puts back only the progress of `b` (placements, history, skipped openings, marks, queue, journal): the « Annuler »
 * of a wipe, so settings, tiers and highlight overrides changed meanwhile stay. A tier its placements need, deleted
 * meanwhile, comes back from `b`.
 */
export function restoreProgress(b: Backup, redo: RedoEntry[] = []): Promise<void> {
  return db.transaction("rw", ALL_TABLES(), async () => {
    await clearProgress();
    const present = new Set(await db.tiers.toCollection().primaryKeys());
    const needed = new Set(b.placements.map((p) => p.tier));
    await db.tiers.bulkPut(b.tiers.filter((t) => needed.has(t.id) && !present.has(t.id)));
    await db.placements.bulkPut(b.placements);
    await db.history.bulkPut(b.history);
    await db.skipped.bulkPut(b.skipped);
    await db.flags.bulkPut(b.flags ?? []);
    if (b.queue !== null) await db.meta.put({ key: "queue", value: b.queue });
    await putDuels(b.duels ?? []);
    if (b.journal !== undefined) await db.journal.bulkPut(b.journal);
    await writeRedo(redo);
  });
}

/**
 * Clears the tier list and the progress: placements, history, skipped openings, « à revoir » marks, queue, journal.
 * Tiers, settings, highlight overrides, ratings and reports stay. Snapshot and clearing share one transaction; resolves
 * to the state before, for « Annuler ».
 */
export function wipeProgress(): Promise<Before> {
  return db.transaction("rw", ALL_TABLES(), async () => {
    const before = await readBefore();
    await clearProgress();
    return before;
  });
}

/** Replaces every table with the backup's rows; snapshot and replacing share one transaction. Resolves to the state before. */
export function replaceWithBackup(b: Backup): Promise<Before> {
  return db.transaction("rw", ALL_TABLES(), async () => {
    const before = await readBefore();
    await restoreBackup(b);
    return before;
  });
}
