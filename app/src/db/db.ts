import Dexie, { type EntityTable } from "dexie";
import type { QueueState, SkipEntry } from "../domain/queue";
import type { Tier } from "../domain/tiers";

export type Snapshot = { song: string; anime: string; thumb: string };
export type Placement = { themeId: string; tier: Tier; order: string; snapshot: Snapshot };
export type HistoryEntry = {
  id?: number;
  at: number;
  kind: "rank" | "move" | "skip";
  themeId: string;
  before: Placement | null;
  after: Placement | null;
  queueBefore: QueueState;
  skippedBefore: SkipEntry | null;
};
export type MetaRow = { key: string; value: QueueState };
export type SettingRow = { key: string; value: unknown };
export type HighlightOverride = { themeId: string; start: number };

export const HISTORY_LIMIT = 30;

export class TierDB extends Dexie {
  placements!: EntityTable<Placement, "themeId">;
  history!: EntityTable<HistoryEntry, "id">;
  skipped!: EntityTable<SkipEntry, "themeId">;
  meta!: EntityTable<MetaRow, "key">;
  settings!: EntityTable<SettingRow, "key">;
  highlightOverrides!: EntityTable<HighlightOverride, "themeId">;

  constructor() {
    super("opening-tierlist");
    this.version(1).stores({
      placements: "themeId, tier",
      history: "++id",
      skipped: "themeId",
      meta: "key",
      settings: "key",
      highlightOverrides: "themeId",
    });
  }
}

export const db = new TierDB();
