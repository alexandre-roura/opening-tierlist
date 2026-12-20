import { generateNKeysBetween } from "fractional-indexing";
import { resolveId } from "../catalog/catalog";
import type { Backup } from "../db/backup";
import type { Placement, Report } from "../db/db";
import {
  byDate,
  deletedTiers,
  isThemeRow,
  type JournalRow,
  type Spot,
  standingRows,
  type ThemeRow,
  type TierRow,
} from "./journal";
import { byOrder } from "./order";
import { DEFAULT_TIERS, MAX_TIERS, type Tier, type TierDef } from "./tiers";

export type MergeResult = {
  /** The local state with the other one merged in, ready for `restoreBackup`. */
  backup: Backup;
  /** False: the other side had nothing new, `backup` is the local state as it was (undo history included). */
  changed: boolean;
  /** Openings, seen from the local side. `moved`: to another tier. `removed`: undone on the other side. */
  added: number;
  moved: number;
  removed: number;
};

type Side = {
  placed: Map<string, Placement>;
  tiers: Map<Tier, TierDef>;
  /** Ids of its journal rows. */
  rows: Set<string>;
  /** Its own last word on each opening, then on its skips. */
  last: Map<string, ThemeRow>;
  lastSkip: Map<string, ThemeRow>;
};

/** Where a merged opening comes from; `side` null: a place known from the journal alone. */
type Pick = { themeId: string; tier: Tier; side: Side | null; spot: Spot; snapshot: Placement["snapshot"] };

const mapBy = <T, K>(rows: readonly T[], key: (row: T) => K) => new Map(rows.map((r) => [key(r), r]));
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
/** Sorted by primary key, as an export is. */
const sorted = <T>(rows: Iterable<T>, key: (row: T) => string): T[] =>
  [...rows].sort((a, b) => compare(key(a), key(b)));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Rows follow the catalog's renamed ids; on a collision the opening's own row wins over the renamed one. */
function follow<T extends { themeId: string }>(rows: readonly T[], aliases: Record<string, string>): T[] {
  const out = new Map<string, T>();
  for (const r of rows) {
    const id = resolveId(r.themeId, aliases);
    if (id === r.themeId) out.set(id, r);
    else if (!out.has(id)) out.set(id, { ...r, themeId: id });
  }
  return sorted(out.values(), (r) => r.themeId);
}

/** Reports, one per opening and type: the latest one stays. */
function followReports(rows: readonly Report[], aliases: Record<string, string>): Report[] {
  const out = new Map<string, Report>();
  for (const r of rows) {
    const themeId = resolveId(r.themeId, aliases);
    const key = JSON.stringify([themeId, r.type]);
    const own = out.get(key);
    if (!own || own.at < r.at) out.set(key, themeId === r.themeId ? r : { ...r, themeId });
  }
  return sorted(out.values(), (r) => `${r.themeId} ${r.type}`);
}

function normalize(b: Backup, aliases: Record<string, string>) {
  const journal = [...mapBy(b.journal ?? [], (r) => r.id).values()].map((r) => {
    if (!isThemeRow(r)) return r;
    const themeId = resolveId(r.themeId, aliases);
    return themeId === r.themeId ? r : { ...r, themeId };
  });
  return {
    tiers: sorted(mapBy(b.tiers, (t) => t.id).values(), (t) => t.id),
    placements: follow(b.placements, aliases),
    skipped: follow(b.skipped, aliases),
    highlightOverrides: follow(b.highlightOverrides, aliases),
    ratings: follow(b.ratings ?? [], aliases),
    flags: follow(b.flags ?? [], aliases),
    reports: followReports(b.reports ?? [], aliases),
    journal: sorted(journal, (r) => r.id),
  };
}

/**
 * The last standing row on where each opening is. Skips say nothing of it; nor does an « align » to nowhere (an old
 * backup put back): no one took the opening out, so it stays on the side that has it.
 */
export function lastPlaces(standing: readonly JournalRow[]): Map<string, ThemeRow> {
  return mapBy(
    standing.filter(isThemeRow).filter((r) => r.to !== null || (r.from !== null && r.kind !== "align")),
    (r) => r.themeId,
  );
}

function sideOf(b: ReturnType<typeof normalize>): Side {
  const standing = standingRows(b.journal);
  return {
    placed: mapBy(b.placements, (p) => p.themeId),
    tiers: mapBy(b.tiers, (t) => t.id),
    rows: new Set(b.journal.map((r) => r.id)),
    last: lastPlaces(standing),
    lastSkip: mapBy(
      standing.filter(isThemeRow).filter((r) => r.kind === "skip"),
      (r) => r.themeId,
    ),
  };
}

/** Inserts `guests` into `base`, each next to its neighbour in `order`, the sequence they come from. */
function weave(base: readonly string[], order: readonly string[], guests: ReadonlySet<string>): string[] {
  const out = [...base];
  order.forEach((id, i) => {
    if (!guests.has(id)) return;
    const before = order.slice(0, i).findLast((x) => out.includes(x));
    const after = order.slice(i + 1).find((x) => out.includes(x));
    if (before !== undefined) out.splice(out.indexOf(before) + 1, 0, id);
    else if (after !== undefined) out.splice(out.indexOf(after), 0, id);
    else out.push(id);
  });
  return out;
}

/** Strictly increasing keys for `ids`, in this order: those in `kept` stay, the others fit in between. */
function dealKeys(ids: readonly string[], kept: ReadonlyMap<string, string>): Map<string, string> {
  const keys = new Map<string, string>();
  let last: string | null = null;
  let waiting: string[] = [];
  const deal = (group: readonly string[], from: string | null, to: string | null) => {
    const dealt = generateNKeysBetween(from, to, group.length);
    group.forEach((id, i) => {
      keys.set(id, dealt[i] as string);
    });
  };
  try {
    for (const id of ids) {
      const key = kept.get(id);
      if (key === undefined || (last !== null && key <= last)) {
        waiting.push(id);
        continue;
      }
      if (waiting.length > 0) deal(waiting, last, key);
      waiting = [];
      keys.set(id, key);
      last = key;
    }
    if (waiting.length > 0) deal(waiting, last, null);
  } catch {
    // A key from elsewhere, that no new one can follow: the whole list gets new ones.
    deal(ids, null, null);
  }
  return keys;
}

const tierIdsOf = (side: Side): Tier[] => [...side.tiers.values()].sort(byOrder).map((t) => t.id);

/** The local tier, except for what only the other side changed from the default. */
function mergeTier(local: TierDef, other: TierDef | undefined): TierDef {
  const seed = DEFAULT_TIERS.find((t) => t.id === local.id);
  if (!seed || !other) return local;
  return {
    ...local,
    label: local.label === seed.label ? other.label : local.label,
    color: local.color === seed.color ? other.color : local.color,
  };
}

function union<T extends { themeId: string }>(mine: T[], theirs: T[], both: (a: T, b: T) => T): T[] {
  const out = mapBy(mine, (r) => r.themeId);
  for (const r of theirs) {
    const own = out.get(r.themeId);
    out.set(r.themeId, own ? both(own, r) : r);
  }
  return sorted(out.values(), (r) => r.themeId);
}

/**
 * Merges `other` into `local`: the one rule for an imported file and for a sync between devices. Pure;
 * `mergeWithBackup` (db/merge.ts) writes the result.
 *
 * - Openings: the journals add up, the last standing action on each opening wins; without any, the local place is
 *   kept, else the other one is taken. An undone action goes with its undo. Each side keeps its relative order.
 * - Tiers meet by id. One deleted on a side: its openings go where that side sent them. Past MAX_TIERS, the least
 *   filled of the tiers only one side has are deleted the same way, with a row in the journal.
 * - Labels and colours: the local ones, unless only the other side changed the default. Order of the tiers: local.
 * - « À revoir » marks and reports: those of both sides.
 * - Duels under way: the local ones, then those of the tiers without any here.
 * - Settings and game in progress: local. Undo history: dropped as soon as anything changes.
 */
export function mergeBackup(
  local: Backup,
  other: Backup,
  { aliases = {} }: { aliases?: Record<string, string> } = {},
): MergeResult {
  const mine = normalize(local, aliases);
  const theirs = normalize(other, aliases);
  const l = sideOf(mine);
  const o = sideOf(theirs);

  const journal = [...mine.journal, ...theirs.journal.filter((r) => !l.rows.has(r.id))];
  const standing = standingRows(journal);
  const stands = new Set(standing.map((r) => r.id));
  const last = lastPlaces(standing);
  /** Where an opening was before the oldest of its actions undone since. */
  const beforeUndone = new Map<string, Spot | null>();
  for (const r of journal.filter(isThemeRow).sort(byDate).reverse())
    if (!stands.has(r.id) && r.undoes === undefined && r.kind !== "skip") beforeUndone.set(r.themeId, r.from);

  // --- Tiers ---
  const tierIds = new Set([...l.tiers.keys(), ...o.tiers.keys()]);
  const deleted = deletedTiers(journal);
  /** The tier that now holds what was in `id`; undefined when its trail is lost. */
  const heir = (id: Tier): Tier | undefined => {
    const seen = new Set<Tier>();
    let at: Tier | undefined = id;
    while (at !== undefined && !tierIds.has(at)) {
      if (seen.has(at)) return undefined;
      seen.add(at);
      at = deleted.get(at)?.into;
    }
    return at;
  };
  for (const [id, row] of [...deleted].sort(([, a], [, b]) => byDate(a, b))) {
    // A side that has the tier although its journal tells the deletion got it back since: it stays.
    if (!tierIds.has(id) || [l, o].some((s) => s.tiers.has(id) && s.rows.has(row.id))) continue;
    // So does a tier whose openings would have nowhere to go (each side deleted the other's target).
    const into = row.into === undefined ? undefined : heir(row.into);
    if (into !== undefined && into !== id) tierIds.delete(id);
  }

  // --- Where each opening goes ---
  const pickFor = (themeId: string): Pick | null => {
    const a = l.placed.get(themeId);
    const b = o.placed.get(themeId);
    const any = a ?? b;
    if (!any) return null;
    const pick = (side: Side | null, spot: Spot, tier = spot.tier): Pick => ({
      themeId,
      tier: heir(tier) ?? (heir(any.tier) as Tier),
      side,
      spot,
      snapshot: (side?.placed.get(themeId) ?? any).snapshot,
    });
    const row = last.get(themeId);
    if (row) {
      if (!row.to) return null;
      return a && (!b || l.rows.has(row.id)) ? pick(l, a, row.to.tier) : pick(o, b ?? any, row.to.tier);
    }
    // A side whose own last action has been undone since tells a place that no longer holds.
    const holds = (s: Side) => stands.has(s.last.get(themeId)?.id ?? "") || !s.last.has(themeId);
    if (a && holds(l)) return pick(l, a);
    if (b && holds(o)) return pick(o, b);
    const spot = beforeUndone.get(themeId);
    return spot ? pick(null, spot) : null;
  };
  const pickAll = () =>
    sorted(new Set([...l.placed.keys(), ...o.placed.keys()]), (id) => id)
      .map(pickFor)
      .filter((p) => p !== null);

  let picks = pickAll();
  if (tierIds.size > MAX_TIERS) {
    const count = (id: Tier) => picks.filter((p) => p.tier === id).length;
    const dropped = [...tierIds]
      .filter((id) => !(l.tiers.has(id) && o.tiers.has(id)))
      .sort((a, b) => count(a) - count(b) || compare(a, b))
      .slice(0, tierIds.size - MAX_TIERS);
    const stays = [...tierIds].filter((id) => !dropped.includes(id));
    const fullest = [...stays].sort((a, b) => count(b) - count(a) || compare(a, b))[0] as Tier;
    const dates = [Date.parse(local.exportedAt), Date.parse(other.exportedAt), ...journal.map((r) => r.at)];
    const at = Math.max(0, ...dates.filter(Number.isFinite));
    for (const id of dropped) {
      // As a deletion by hand: the next tier of the side it comes from, else the previous one.
      const side = l.tiers.has(id) ? l : o;
      const ids = tierIdsOf(side);
      const i = ids.indexOf(id);
      const into =
        ids.slice(i + 1).find((x) => stays.includes(x)) ??
        ids.slice(0, i).findLast((x) => stays.includes(x)) ??
        fullest;
      const tier = side.tiers.get(id) as TierDef;
      // The id tells the outcome: both devices write the same row.
      const action = `merge-${id}-${into}`;
      const row: TierRow = { id: `${action}-0`, action, at, kind: "tier-delete", tier, into };
      journal.push(row);
      deleted.set(id, row);
      tierIds.delete(id);
    }
    picks = pickAll();
  }

  const tierOrder = weave(
    tierIdsOf(l).filter((id) => tierIds.has(id)),
    tierIdsOf(o),
    new Set([...tierIds].filter((id) => !l.tiers.has(id))),
  );
  const tierKeys = dealKeys(tierOrder, new Map([...l.tiers].map(([id, t]) => [id, t.order])));
  const tiers = tierOrder.map((id): TierDef => {
    const own = l.tiers.get(id);
    const tier = own ? mergeTier(own, o.tiers.get(id)) : (o.tiers.get(id) as TierDef);
    return { ...tier, order: tierKeys.get(id) as string };
  });

  // --- Order in each tier ---
  /** What this side has in `tier` by now: its own openings there, then those of its tiers deleted since. */
  const sequence = (side: Side, tier: Tier): string[] => {
    const rank = new Map(tierIdsOf(side).map((id, i) => [id, id === tier ? -1 : i]));
    const at = (p: Placement) => rank.get(p.tier) ?? 0;
    return [...side.placed.values()]
      .filter((p) => heir(p.tier) === tier)
      .sort((a, b) => at(a) - at(b) || byOrder(a, b) || compare(a.themeId, b.themeId))
      .map((p) => p.themeId);
  };
  const placements = tierOrder.flatMap((tier) => {
    const here = mapBy(
      picks.filter((p) => p.tier === tier),
      (p) => p.themeId,
    );
    const from = (side: Side | null) =>
      new Set([...here.values()].filter((p) => p.side === side).map((p) => p.themeId));
    /** The side's order; last, the openings its journal puts here but the side itself elsewhere. */
    const all = (side: Side) => [...new Set([...sequence(side, tier), ...from(side)])];
    const own = from(l);
    const ids = weave(
      all(l).filter((id) => own.has(id)),
      all(o),
      from(o),
    );
    const kept = new Map<string, string>();
    for (const id of own) {
      const p = l.placed.get(id) as Placement;
      if (p.tier === tier) kept.set(id, p.order);
    }
    for (const id of from(null)) {
      const order = here.get(id)?.spot.order ?? "";
      const i = ids.findIndex((x) => (kept.get(x) ?? "") > order);
      ids.splice(i === -1 ? ids.length : i, 0, id);
    }
    const keys = dealKeys(ids, kept);
    return ids.map((themeId): Placement => {
      const { spot, snapshot } = here.get(themeId) as Pick;
      const { placedAt } = spot;
      const dated = placedAt === undefined ? {} : { placedAt };
      return { themeId, tier, order: keys.get(themeId) as string, snapshot, ...dated };
    });
  });

  // --- The rest ---
  const placedIds = new Set(placements.map((p) => p.themeId));
  /** `atRanked` counts the openings ranked then: shifted, so that a skipped one rests as long as it had left. */
  const skipsOf = (side: Side, b: typeof mine) =>
    b.skipped
      .filter((s) => {
        const row = side.lastSkip.get(s.themeId);
        return !placedIds.has(s.themeId) && (!row || stands.has(row.id));
      })
      .map((s) => ({ ...s, atRanked: s.atRanked + placements.length - b.placements.length }));

  const merged: typeof mine = {
    tiers: sorted(tiers, (t) => t.id),
    placements: sorted(placements, (p) => p.themeId),
    skipped: union(skipsOf(l, mine), skipsOf(o, theirs), (a) => a),
    highlightOverrides: union(mine.highlightOverrides, theirs.highlightOverrides, (a) => a),
    ratings: union(mine.ratings, theirs.ratings, (a, b) => ({ ...a, scores: { ...b.scores, ...a.scores } })),
    flags: union(mine.flags, theirs.flags, (a) => a),
    reports: followReports([...mine.reports, ...theirs.reports], aliases),
    journal: sorted(journal, (r) => r.id),
  };
  const counts = {
    added: placements.filter((p) => !l.placed.has(p.themeId)).length,
    moved: placements.filter((p) => (l.placed.get(p.themeId)?.tier ?? p.tier) !== p.tier).length,
    removed: mine.placements.filter((p) => !placedIds.has(p.themeId)).length,
  };
  if (isSame(merged, mine)) return { backup: local, changed: false, ...counts };
  // A tier's duels go on where they were here; those of a tier without any come from the other side.
  const own = new Set(local.duels?.map((d) => d.key));
  const duels = [...(local.duels ?? []), ...(other.duels ?? []).filter((d) => !own.has(d.key))];
  return {
    backup: { ...local, ...merged, duels, queue: local.queue ?? other.queue, history: [] },
    changed: true,
    ...counts,
  };
}

/** Same rows; a placement's fields may come in another order. */
function isSame(a: ReturnType<typeof normalize>, b: ReturnType<typeof normalize>): boolean {
  const flat = (x: typeof a) => ({
    ...x,
    tiers: x.tiers.map((t) => [t.id, t.label, t.color, t.order]),
    placements: x.placements.map((p) => [p.themeId, p.tier, p.order, p.placedAt]),
  });
  return same(flat(a), flat(b));
}
