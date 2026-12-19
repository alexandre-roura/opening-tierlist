import type { Tier, TierDef } from "./tiers";

/** Where an opening sits: enough to rebuild its placement on another device. */
export type Spot = { tier: Tier; order: string; placedAt?: number };

type Base = {
  /** Unique across devices: the same row read twice (import, sync) is the same id. */
  id: string;
  /** The gesture this row comes from: a tier deletion writes one row per opening, all with the same `action`. */
  action: string;
  at: number;
  /** On an « undo »: the `action` it cancels. Missing when that action predates the journal. */
  undoes?: string;
};
/**
 * What happened to one opening. `from` / `to`: null when it is not in the tier list. « align »: no gesture, the
 * placement changed under the journal (backup without a journal, catalog alias).
 */
export type ThemeRow = Base & {
  kind: "rank" | "move" | "skip" | "tier-delete" | "undo" | "align";
  themeId: string;
  from: Spot | null;
  to: Spot | null;
};
/** A tier deleted (its openings went to `into`), or brought back by an « undo ». */
export type TierRow = Base & { kind: "tier-delete" | "undo"; tier: TierDef; into?: Tier };
export type JournalRow = ThemeRow | TierRow;

export const isThemeRow = (r: JournalRow): r is ThemeRow => "themeId" in r;

/** Oldest first; same order on every device, whatever the order the rows came in. */
export const byDate = (a: JournalRow, b: JournalRow): number =>
  a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * The rows that still hold: an undone action and its undo cancel each other out. So an undo never beats what
 * another device did meanwhile. An undo whose action is not in `rows` counts as an action of its own.
 */
export function standingRows(rows: readonly JournalRow[]): JournalRow[] {
  const actions = new Set(rows.map((r) => r.action));
  const undone = new Set(rows.flatMap((r) => (r.undoes !== undefined ? [r.undoes] : [])));
  return rows
    .filter((r) => !undone.has(r.action) && !(r.undoes !== undefined && actions.has(r.undoes)))
    .sort(byDate);
}

/** The last action that still holds, per opening: between two devices, it wins. */
export function latestByTheme(rows: readonly JournalRow[]): Map<string, ThemeRow> {
  return new Map(
    standingRows(rows)
      .filter(isThemeRow)
      .map((r) => [r.themeId, r]),
  );
}

/** The deletions that still hold, by tier id. */
export function deletedTiers(rows: readonly JournalRow[]): Map<Tier, TierRow> {
  const last = new Map<Tier, TierRow>();
  for (const r of standingRows(rows)) if (!isThemeRow(r)) last.set(r.tier.id, r);
  return new Map([...last].filter(([, r]) => r.kind === "tier-delete"));
}
