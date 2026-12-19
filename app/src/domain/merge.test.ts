import { describe, expect, it } from "vitest";
import { type Backup, parseBackup } from "../db/backup";
import { mergeBackup } from "./merge";
import { Device, legacy } from "./merge.device";
import { mulberry32 } from "./queue";
import { MAX_TIERS } from "./tiers";

const merged = (a: Device, b: Device) => new Device("m", mergeBackup(a.b, b.b).backup);
/** The journal-less version of a device. */
const before12 = (d: Device) => new Device(d.name, legacy(d.b));
/** Opening → tier. */
const where = (b: Backup) =>
  Object.fromEntries(b.placements.map((p): [string, string] => [p.themeId, p.tier]).sort());
const ids = (b: Backup) => b.tiers.map((t) => t.id).sort();
const tierIds = (d: Device) => d.tiers.map((t) => t.id);

describe("openings", () => {
  it("those of both sides, none lost", () => {
    const m = merged(new Device("a").put(1, "x", "S"), new Device("b").put(2, "y", "B"));
    expect(where(m.b)).toEqual({ x: "S", y: "B" });
  });

  it("ranked on both sides: the most recent action wins, with its date", () => {
    const a = new Device("a").put(5, "x", "S");
    const b = new Device("b").put(9, "x", "B");
    for (const m of [merged(a, b), merged(b, a)]) expect(m.of("x")).toMatchObject({ tier: "B", placedAt: 9 });
  });

  it("no journal: the local place is kept, the missing openings come", () => {
    const a = before12(new Device("a").put(1, "x", "S"));
    const b = before12(new Device("b").put(9, "x", "B").put(9, "y", "B"));
    expect(where(merged(a, b).b)).toEqual({ x: "S", y: "B" });
  });

  it("an undone rank does not come back from the other side", () => {
    const b = new Device("b").put(1, "x", "S");
    const a = b.fork("a").undo(2);
    for (const m of [merged(a, b), merged(b, a)]) expect(where(m.b)).toEqual({});
  });

  it("undone moves: back where it was before the oldest one", () => {
    const base = before12(new Device("o").put(1, "x", "B"));
    base.b.journal = [];
    const b = base.fork("b").put(3, "x", "S").put(4, "x", "D");
    const a = b.fork("a").undo(5).undo(6);
    for (const m of [merged(a, b), merged(b, a)]) expect(where(m.b)).toEqual({ x: "B" });
  });

  it("a later skip never takes a ranked opening away, and its entry goes", () => {
    const a = new Device("a").put(1, "x", "S");
    const b = new Device("b").skip(5, "x");
    for (const m of [merged(a, b), merged(b, a)]) {
      expect(where(m.b)).toEqual({ x: "S" });
      expect(m.b.skipped).toEqual([]);
    }
  });

  it("an old backup put back on one side takes nothing away from the other", () => {
    const b = new Device("b").put(1, "x", "S");
    const a = b.fork("a").restore(9, new Device("old").b);
    expect(where(a.b)).toEqual({});
    for (const m of [merged(a, b), merged(b, a)]) expect(where(m.b)).toEqual({ x: "S" });
  });

  it("ids renamed in the catalog are the same opening", () => {
    const a = new Device("a").put(1, "new", "S");
    const b = new Device("b").put(5, "old", "B").skip(6, "old2");
    const m = mergeBackup(a.b, b.b, { aliases: { old: "new", old2: "new2" } }).backup;
    expect(where(m)).toEqual({ new: "B" });
    expect(m.skipped.map((s) => s.themeId)).toEqual(["new2"]);
  });
});

describe("order in a tier", () => {
  it("each side keeps its own, the local keys do not move", () => {
    const base = new Device("o").put(1, "p", "S").put(2, "q", "S");
    const a = base.fork("a").put(3, "a1", "S", 1);
    const b = base.fork("b").put(3, "b1", "S", 1).put(4, "b2", "S", 2).put(5, "b3", "S");
    const m = merged(a, b);
    expect(m.inTier("S")).toEqual(["p", "b1", "b2", "a1", "q", "b3"]);
    for (const id of ["p", "a1", "q"]) expect(m.of(id)?.order).toBe(a.of(id)?.order);
  });

  it("nothing in common: the local ones first", () => {
    const a = new Device("a").put(1, "a1", "S").put(2, "a2", "S");
    const b = new Device("b").put(1, "b1", "S").put(2, "b2", "S");
    expect(merged(a, b).inTier("S")).toEqual(["a1", "a2", "b1", "b2"]);
  });

  it("a later reorder on the other side is followed", () => {
    const a = new Device("o").put(1, "p", "S").put(2, "q", "S").put(3, "r", "S");
    expect(merged(a, a.fork("b").put(5, "r", "S", 0)).inTier("S")).toEqual(["r", "p", "q"]);
  });

  it("a key nothing can follow: the tier gets new ones", () => {
    const a = new Device("a").put(1, "a1", "S");
    a.b.placements = a.b.placements.map((p) => ({ ...p, order: "!" }));
    expect(merged(a, new Device("b").put(1, "b1", "S")).inTier("S")).toEqual(["a1", "b1"]);
  });
});

describe("tiers", () => {
  it("same id, same tier: the local label and colour, unless only the other side changed them", () => {
    const a = new Device("a").editTier("A", { label: "Top" });
    const b = new Device("b")
      .editTier("A", { label: "Super" })
      .editTier("S", { label: "GOAT", color: "pink" });
    const looks = Object.fromEntries(merged(a, b).b.tiers.map((t) => [t.id, [t.label, t.color]]));
    expect(looks).toMatchObject({ S: ["GOAT", "pink"], A: ["Top", "orange"] });
  });

  it("one added on the other side takes its place in the order", () => {
    expect(tierIds(merged(new Device("a"), new Device("b").addTier("t", 1)))).toEqual([
      "S",
      "t",
      "A",
      "B",
      "C",
      "D",
    ]);
  });

  it("one deleted on a side: what the other side put there since follows", () => {
    const base = new Device("o").put(1, "x", "B");
    const a = base.fork("a").deleteTier(3, "B");
    const b = base.fork("b").put(5, "y", "B");
    for (const m of [merged(a, b), merged(b, a)]) {
      expect(tierIds(m)).toEqual(["S", "A", "C", "D"]);
      expect(where(m.b)).toEqual({ x: "C", y: "C" });
    }
  });

  it("a deletion undone: the tier and its openings are back", () => {
    const b = new Device("b").put(1, "x", "B").deleteTier(2, "B");
    const a = b.fork("a").undo(3);
    for (const m of [merged(a, b), merged(b, a)]) {
      expect(tierIds(m)).toEqual(["S", "A", "B", "C", "D"]);
      expect(where(m.b)).toEqual({ x: "B" });
    }
  });

  it("each side deleted the other's last one: one of the two stays, with everything", () => {
    const base = new Device("o").deleteTier(1, "S").deleteTier(1, "A").deleteTier(1, "B");
    base.put(2, "c", "C").put(2, "d", "D");
    const a = base.fork("a").deleteTier(3, "C");
    const b = base.fork("b").deleteTier(4, "D");
    for (const m of [merged(a, b), merged(b, a)]) {
      expect(tierIds(m)).toEqual(["D"]);
      expect(where(m.b)).toEqual({ c: "D", d: "D" });
    }
  });

  it("past 10: the least filled of those only one side has give way to their neighbour", () => {
    const a = new Device("a");
    const b = new Device("b");
    for (let i = 0; i < 4; i++) {
      a.addTier(`a${i}`)
        .put(i + 1, `xa${i}`, `a${i}`)
        .put(i + 1, `ya${i}`, `a${i}`);
      b.addTier(`b${i}`).put(i + 1, `xb${i}`, `b${i}`);
    }
    for (const m of [merged(a, b), merged(b, a)]) {
      expect(tierIds(m).sort()).toEqual(["A", "B", "C", "D", "S", "a0", "a1", "a2", "a3", "b3"]);
      expect(where(m.b)).toMatchObject({ xa0: "a0", xb0: "b3", xb1: "b3", xb2: "b3", xb3: "b3" });
    }
  });
});

describe("the rest", () => {
  it("notes: every criterion kept, the local score first", () => {
    const a = new Device("a");
    const b = new Device("b");
    a.b.ratings = [{ themeId: "x", scores: { 1: 5 } }];
    b.b.ratings = [
      { themeId: "x", scores: { 1: 2, 2: 3 } },
      { themeId: "y", scores: { 1: 1 } },
    ];
    expect(merged(a, b).b.ratings).toEqual([
      { themeId: "x", scores: { 1: 5, 2: 3 } },
      { themeId: "y", scores: { 1: 1 } },
    ]);
  });

  it("the local settings and game stay; the highlights add up", () => {
    const a = new Device("a").put(1, "x", "S");
    const b = new Device("b").put(1, "y", "S");
    a.b.queue = { seed: 7, draws: 3, current: "z", lastFranchise: null };
    a.b.settings = [{ key: "clipLen", value: 15 }];
    b.b.settings = [{ key: "clipLen", value: 30 }];
    a.b.highlightOverrides = [{ themeId: "x", start: 1 }];
    b.b.highlightOverrides = [
      { themeId: "x", start: 2 },
      { themeId: "y", start: 3 },
    ];
    const m = merged(a, b).b;
    expect([m.queue, m.settings]).toEqual([a.b.queue, a.b.settings]);
    expect(m.highlightOverrides.map((h) => h.start)).toEqual([1, 3]);
  });

  it("a skipped opening rests as long as it had left", () => {
    const a = new Device("a").skip(1, "s").put(2, "x", "S");
    const b = new Device("b").put(1, "y", "S").put(1, "z", "S").skip(3, "t");
    const m = merged(a, b).b;
    expect(m.skipped.map((s) => [s.themeId, m.placements.length - s.atRanked])).toEqual([
      ["s", 1],
      ["t", 0],
    ]);
  });

  it("an undone skip does not come back", () => {
    const b = new Device("b").skip(1, "s");
    expect(merged(b.fork("a").undo(2), b).b.skipped).toEqual([]);
    expect(merged(b, b.fork("a").undo(2)).b.skipped).toEqual([]);
  });

  it("the undo history goes, unless nothing changed", () => {
    const a = new Device("a").put(1, "x", "S");
    expect(merged(a, new Device("b").put(2, "y", "S")).b.history).toEqual([]);
    const same = mergeBackup(a.b, a.b);
    expect(same).toMatchObject({ changed: false, added: 0, moved: 0, removed: 0 });
    expect(same.backup).toEqual(a.b);
  });

  it("counts what changed on the local side", () => {
    const a = new Device("o").put(1, "x", "S").put(1, "u", "S");
    const b = a.fork("b").undo(3).put(4, "x", "B").put(5, "y", "B").put(6, "z", "B");
    expect(mergeBackup(a.b, b.b)).toMatchObject({ changed: true, added: 2, moved: 1, removed: 1 });
  });
});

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
function pair(seed: number): { a: Backup; b: Backup } {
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

const SEEDS = Array.from({ length: 200 }, (_, i) => i + 1);

/** Every mix of backups with and without a journal. */
const mixes = ({ a, b }: { a: Backup; b: Backup }): [Backup, Backup][] => [
  [a, b],
  [a, legacy(b)],
  [legacy(a), b],
  [legacy(a), legacy(b)],
];

describe("any two devices", () => {
  it("merging the same file twice changes nothing more", () => {
    for (const seed of SEEDS)
      for (const [x, y] of mixes(pair(seed))) {
        const once = mergeBackup(x, y).backup;
        const twice = mergeBackup(once, y);
        expect(twice.backup, `seed ${seed}`).toEqual(once);
        expect(twice.changed, `seed ${seed}`).toBe(false);
      }
  });

  it("A+B and B+A: the same openings in the same tiers", () => {
    for (const seed of SEEDS) {
      const { a, b } = pair(seed);
      const ab = mergeBackup(a, b).backup;
      const ba = mergeBackup(b, a).backup;
      expect(where(ab), `seed ${seed}`).toEqual(where(ba));
      expect(ids(ab), `seed ${seed}`).toEqual(ids(ba));
    }
  });

  it("two devices that merge each other end up alike", () => {
    for (const seed of SEEDS) {
      const { a, b } = pair(seed);
      const ab = mergeBackup(a, b).backup;
      const back = mergeBackup(b, ab).backup;
      expect(where(back), `seed ${seed}`).toEqual(where(ab));
    }
  });

  it("no ranked opening is lost, short of an undo", () => {
    for (const seed of SEEDS)
      for (const [x, y] of mixes(pair(seed))) {
        const m = where(mergeBackup(x, y).backup);
        const undone = new Set(
          [...(x.journal ?? []), ...(y.journal ?? [])].flatMap((r) =>
            "themeId" in r && r.kind === "undo" && r.to === null ? [r.themeId] : [],
          ),
        );
        for (const p of [...x.placements, ...y.placements])
          if (!undone.has(p.themeId)) expect(m, `seed ${seed}`).toHaveProperty(p.themeId);
      }
  });

  it("a valid backup, without two equal keys in a tier", () => {
    for (const seed of SEEDS)
      for (const [x, y] of mixes(pair(seed))) {
        const m = mergeBackup(x, y).backup;
        expect(parseBackup(JSON.stringify(m)), `seed ${seed}`).toEqual(m);
        const keys = m.placements.map((p) => `${p.tier} ${p.order}`);
        expect(new Set(keys).size, `seed ${seed}`).toBe(keys.length);
        expect(new Set(m.tiers.map((t) => t.order)).size).toBe(m.tiers.length);
      }
  });

  it("the openings that stay in their local tier keep their order", () => {
    for (const seed of SEEDS) {
      const { a, b } = pair(seed);
      const local = new Device("a", a);
      const m = new Device("m", mergeBackup(a, legacy(b)).backup);
      for (const t of m.tiers) {
        const was = local.inTier(t.id).filter((id) => m.of(id)?.tier === t.id);
        expect(
          m.inTier(t.id).filter((id) => was.includes(id)),
          `seed ${seed}`,
        ).toEqual(was);
      }
    }
  });
});
