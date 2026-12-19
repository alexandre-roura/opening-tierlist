import Dexie, { type EntityTable, type Table } from "dexie";
import type { DuelState } from "../domain/duel";
import type { JournalRow } from "../domain/journal";
import type { QueueState, SkipEntry } from "../domain/queue";
import type { Scores } from "../domain/rating";
import { DEFAULT_TIERS, type Tier, type TierDef } from "../domain/tiers";

export type Snapshot = { song: string; anime: string; thumb: string };
export type Placement = {
  themeId: string;
  tier: Tier;
  order: string;
  snapshot: Snapshot;
  /** When it was put in this tier by a gesture; placements older than the journal have none. */
  placedAt?: number;
};
/** Undo of a rank, a move, a skip or a « play now »: one theme's placement, skip entry and the queue before it. */
export type PlacementEntry = {
  id?: number;
  at: number;
  kind: "rank" | "move" | "skip" | "play";
  themeId: string;
  before: Placement | null;
  after: Placement | null;
  queueBefore: QueueState;
  skippedBefore: SkipEntry | null;
  /** Its rows in the journal (`JournalRow.action`); entries older than the journal have none. */
  action?: string;
  /** The « à revoir » mark this move (or « Garder », same place before and after) took off. */
  flag?: FlagRow;
};
/** Undo of a tier deletion: the deleted tier and the placements it held, as they were before. */
export type TierDeleteEntry = {
  id?: number;
  at: number;
  kind: "tier-delete";
  tier: TierDef;
  moved: Placement[];
  action?: string;
};
/** Undo of a visit to a tier's duels: its placements and the state of its duels, as they were before. */
export type DuelEntry = {
  id?: number;
  at: number;
  kind: "duel";
  tier: Tier;
  before: Placement[];
  duelBefore: DuelState | null;
  action?: string;
};
export type HistoryEntry = PlacementEntry | TierDeleteEntry | DuelEntry;
export type MetaRow = { key: string; value: QueueState };
export type SettingRow = { key: string; value: unknown };
export type HighlightOverride = { themeId: string; start: number };
/** The criteria scores given to an opening (« Noter »), kept for its next listen. */
export type RatingRow = { themeId: string; scores: Scores };

/** « À revoir »: an opening marked to be replayed, and when. */
export type FlagRow = { themeId: string; at: number };
/** Ce qui ne va pas : le fichier, la version (longue, doublée…) ou le moment choisi pour l'extrait. */
export type ReportType = "video" | "version" | "clip";
export const REPORT_TYPES: readonly ReportType[] = ["video", "version", "clip"];
export type Report = {
  themeId: string;
  type: ReportType;
  at: number;
  /** Posé par le lecteur après une panne, pas à la main. */
  auto: boolean;
  /** Le fichier en cause : celui qui jouait, ou celui qui est tombé en panne. Absent s'il n'est pas connu. */
  source?: string;
};

export const HISTORY_LIMIT = 30;

const V1 = {
  placements: "themeId, tier",
  history: "++id",
  skipped: "themeId",
  meta: "key",
  settings: "key",
  highlightOverrides: "themeId",
};

/** The one seeding path: v1 → v2 upgrade and fresh install (populate) both land here. */
function seedTiers(tiers: Table<TierDef, string>): Promise<string> {
  return tiers.bulkPut(DEFAULT_TIERS.map((t) => ({ ...t })));
}

export class TierDB extends Dexie {
  placements!: EntityTable<Placement, "themeId">;
  history!: EntityTable<HistoryEntry, "id">;
  skipped!: EntityTable<SkipEntry, "themeId">;
  meta!: EntityTable<MetaRow, "key">;
  settings!: EntityTable<SettingRow, "key">;
  highlightOverrides!: EntityTable<HighlightOverride, "themeId">;
  tiers!: EntityTable<TierDef, "id">;
  ratings!: EntityTable<RatingRow, "themeId">;
  /** Every action ever made, append-only: written by `record` (journal.ts) alone. */
  journal!: EntityTable<JournalRow, "id">;
  flags!: EntityTable<FlagRow, "themeId">;
  reports!: Table<Report, [string, ReportType]>;

  constructor(name = "opening-tierlist") {
    super(name);
    this.version(1).stores(V1);
    // Existing placements stay valid: their `tier` is the letter, which is the default tiers' id.
    this.version(2)
      .stores({ ...V1, tiers: "id" })
      .upgrade((tx) => seedTiers(tx.table("tiers")));
    // A new table only: nothing to move, every other row stays as it is.
    this.version(3).stores({ ...V1, tiers: "id", ratings: "themeId" });
    this.version(4).stores({ journal: "id, at, themeId" });
    this.version(5).stores({ reports: "[themeId+type], themeId" });
    this.version(6).stores({ flags: "themeId" });
    // Dexie runs `upgrade` only on an existing database; a new one (first visit, dev reset) is populated.
    this.on("populate", (tx) => seedTiers(tx.table("tiers")));
  }
}

export const db = new TierDB();
