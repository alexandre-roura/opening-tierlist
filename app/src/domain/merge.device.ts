// Test support: a device in memory, making the same writes as db/actions.ts, without a database.
import type { Backup } from "../db/backup";
import type { HistoryEntry, Placement } from "../db/db";
import type { JournalRow, Spot, ThemeRow } from "./journal";
import { byOrder, keyAt } from "./order";
import { mulberry32 } from "./queue";
import { DEFAULT_TIERS, MAX_TIERS, type TierDef } from "./tiers";

type NewRow = Record<string, unknown>;

export function spot(p: Placement | null | undefined): Spot | null {
  if (!p) return null;
  return { tier: p.tier, order: p.order, ...(p.placedAt === undefined ? {} : { placedAt: p.placedAt }) };
}

/** The same backup, as the app made it before the journal existed. */
export function legacy(b: Backup): Backup {
  const { journal: _, ...rest } = b;
  return {
    ...rest,
    placements: b.placements.map(({ placedAt: _at, ...p }) => p),
    history: b.history.map(({ action: _a, ...h }) => h as HistoryEntry),
  };
}

const empty = (): Backup => ({
  app: "opening-tierlist",
  schemaVersion: 1,
  exportedAt: "2026-12-19T10:00:00.000Z",
  tiers: DEFAULT_TIERS.map((t) => ({ ...t })),
  placements: [],
  history: [],
  skipped: [],
  queue: { seed: 1, draws: 0, current: null, lastFranchise: null },
  settings: [],
  highlightOverrides: [],
  ratings: [],
  journal: [],
});

export class Device {
  b: Backup;
  private n = 0;

  constructor(
    readonly name: string,
    from: Backup = empty(),
  ) {
    this.b = structuredClone(from);
  }

  /** Another device with the same past. */
  fork(name: string): Device {
    return new Device(name, this.b);
  }

  get tiers(): TierDef[] {
    return [...this.b.tiers].sort(byOrder);
  }
  of(id: string): Placement | undefined {
    return this.b.placements.find((p) => p.themeId === id);
  }
  inTier(tier: string): string[] {
    return this.b.placements
      .filter((p) => p.tier === tier)
      .sort(byOrder)
      .map((p) => p.themeId);
  }

  private record(at: number, rows: NewRow[]): string {
    const action = `${this.name}${this.n++}`;
    this.b.journal?.push(...rows.map((r, i) => ({ ...r, id: `${action}-${i}`, action, at }) as JournalRow));
    return action;
  }
  private set(id: string, p: Placement | null | undefined): void {
    this.b.placements = this.b.placements.filter((x) => x.themeId !== id);
    if (p) this.b.placements.push(p);
  }
  private keys(tier: string, but?: string): string[] {
    return this.inTier(tier)
      .filter((id) => id !== but)
      .map((id) => this.of(id)?.order ?? "");
  }
  private log(e: NewRow): void {
    const id = Math.max(0, ...this.b.history.map((h) => h.id ?? 0)) + 1;
    this.b.history.push({ queueBefore: this.b.queue, skippedBefore: null, ...e, id } as HistoryEntry);
  }

  /** Ranks, or moves when already ranked. */
  put(at: number, id: string, tier: string, index = 99): this {
    const before = this.of(id) ?? null;
    const base = before ?? { themeId: id, snapshot: { song: id, anime: id, thumb: "t" } };
    const after: Placement = { ...base, tier, order: keyAt(this.keys(tier, id), index) };
    if (before?.tier !== tier) after.placedAt = at;
    this.set(id, after);
    const kind = before ? "move" : "rank";
    const action = this.record(at, [{ kind, themeId: id, from: spot(before), to: spot(after) }]);
    const skippedBefore = this.b.skipped.find((s) => s.themeId === id) ?? null;
    this.b.skipped = this.b.skipped.filter((s) => s.themeId !== id);
    this.log({ kind, at, themeId: id, before, after, skippedBefore, action });
    return this;
  }

  skip(at: number, id: string): this {
    const skippedBefore = this.b.skipped.find((s) => s.themeId === id) ?? null;
    this.b.skipped = this.b.skipped.filter((s) => s.themeId !== id);
    this.b.skipped.push({ themeId: id, atRanked: this.b.placements.length, seq: at });
    const action = this.record(at, [{ kind: "skip", themeId: id, from: null, to: null }]);
    this.log({ kind: "skip", at, themeId: id, before: null, after: null, skippedBefore, action });
    return this;
  }

  addTier(id: string, index = 99): this {
    const keys = this.tiers.map((t) => t.order);
    this.b.tiers.push({ id, label: id, color: "grey", order: keyAt(keys, index) });
    return this;
  }
  editTier(id: string, o: Partial<TierDef>): this {
    this.b.tiers = this.b.tiers.map((t) => (t.id === id ? { ...t, ...o } : t));
    return this;
  }
  deleteTier(at: number, id: string): this {
    const i = this.tiers.findIndex((t) => t.id === id);
    const tier = this.tiers[i];
    const into = this.tiers[i + 1] ?? this.tiers[i - 1];
    if (!tier || !into) throw new Error(`cannot delete ${id}`);
    const moved = this.inTier(id).flatMap((x) => this.of(x) ?? []);
    const rows: NewRow[] = [{ kind: "tier-delete", tier, into: into.id }];
    for (const p of moved) {
      const after = { ...p, tier: into.id, order: keyAt(this.keys(into.id), 99) };
      this.set(p.themeId, after);
      rows.push({ kind: "tier-delete", themeId: p.themeId, from: spot(p), to: spot(after) });
    }
    this.b.tiers = this.b.tiers.filter((t) => t.id !== id);
    this.log({ kind: "tier-delete", at, tier, moved, action: this.record(at, rows) });
    return this;
  }

  undo(at: number): this {
    const last = this.b.history.at(-1);
    // The game caps the tiers when it adds one, not when an undo brings one back: left out of the model.
    if (!last || last.kind === "duel" || (last.kind === "tier-delete" && this.b.tiers.length >= MAX_TIERS))
      return this;
    this.b.history.pop();
    const undone = { kind: "undo", ...(last.action ? { undoes: last.action } : {}) };
    const ids = last.kind === "tier-delete" ? last.moved.map((p) => p.themeId) : [last.themeId];
    const before = ids.map((id) => spot(this.of(id)));
    const rows: NewRow[] = [];
    if (last.kind === "tier-delete") {
      const keys = this.tiers.map((t) => t.order);
      const i = keys.indexOf(last.tier.order);
      const tier = { ...last.tier, order: i === -1 ? last.tier.order : keyAt(keys, i + 1) };
      rows.push({ ...undone, tier });
      this.b.tiers.push(tier);
      for (const p of last.moved) this.set(p.themeId, p);
    } else {
      if (last.kind !== "skip") this.set(last.themeId, last.before);
      this.b.skipped = this.b.skipped.filter((s) => s.themeId !== last.themeId);
      if (last.skippedBefore) this.b.skipped.push(last.skippedBefore);
    }
    ids.forEach((id, i) => {
      rows.push({ ...undone, themeId: id, from: before[i], to: spot(this.of(id)) });
    });
    this.record(at, rows);
    return this;
  }

  /** « Remplacer » by a backup made before the journal. */
  restore(at: number, old: Backup): this {
    const { journal } = this.b;
    this.b = { ...structuredClone(legacy(old)), journal };
    const last = new Map(
      (journal ?? []).flatMap((r) => ("themeId" in r ? [[r.themeId, r as ThemeRow]] : [])),
    );
    const rows = [...last.values()]
      .map((r) => ({ kind: "align", themeId: r.themeId, from: r.to, to: spot(this.of(r.themeId)) }))
      .filter((r) => r.from?.tier !== r.to?.tier || r.from?.order !== r.to?.order);
    if (rows.length > 0) this.record(at, rows);
    return this;
  }
}

function play(d: Device, rand: () => number, from: number, steps: number, old: Backup): void {
  const pick = <T>(xs: T[]): T => xs[Math.floor(rand() * xs.length)] as T;
  for (let i = 0; i < steps; i++) {
    const at = from + i * 10 + Math.floor(rand() * 10);
    const id = `T${Math.floor(rand() * 24)}`;
    const r = rand();
    if (r < 0.55) d.put(at, id, pick(d.tiers).id, Math.floor(rand() * 5));
    else if (r < 0.62) {
      if (!d.of(id)) d.skip(at, id);
    } else if (r < 0.78) d.undo(at);
    else if (r < 0.88) {
      if (d.tiers.length < MAX_TIERS) d.addTier(`${d.name}t${at}`, Math.floor(rand() * 8));
    } else if (r < 0.95) {
      if (d.tiers.length > 1) d.deleteTier(at, pick(d.tiers).id);
    } else if (r < 0.97) d.restore(at, old);
  }
}

/** Two devices with a common past (journal or not) that then live their own lives. */
export function pair(seed: number): { a: Backup; b: Backup } {
  const rand = mulberry32(seed);
  const base = new Device("o");
  play(base, rand, 0, 12, base.b);
  if (rand() < 0.5) base.b = { ...legacy(base.b), journal: [] };
  const past = structuredClone(base.b);
  const [a, b] = [base.fork("a"), base.fork("b")];
  play(a, rand, 200, Math.floor(rand() * 40), past);
  play(b, rand, 200, Math.floor(rand() * 40), past);
  return { a: a.b, b: b.b };
}
