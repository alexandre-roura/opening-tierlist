import { describe, expect, it } from "vitest";
import {
  choose,
  type DuelState,
  duelOf,
  isDuelState,
  orderOf,
  progress,
  reconcile,
  renameIds,
  settle,
  startDuel,
  undoChoice,
} from "./duel";

/** Small seeded generator (mulberry32): the random cases below are the same at every run. */
function rng(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: readonly T[], rand: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

const names = (n: number) => Array.from({ length: n }, (_, i) => `o${i}`);

/** Answers the duel on screen like someone whose taste is `taste` (best first). */
function answer(s: DuelState, taste: readonly string[]): DuelState {
  const d = duelOf(s);
  if (!d) throw new Error("no duel");
  return choose(s, taste.indexOf(d.left) < taste.indexOf(d.right) ? d.left : d.right);
}

function play(s: DuelState, taste: readonly string[], max = Number.POSITIVE_INFINITY): DuelState {
  let state = s;
  for (let n = 0; n < max && duelOf(state); n++) state = answer(state, taste);
  return state;
}

const sortedSet = (ids: readonly string[]) => [...ids].sort();

describe("startDuel", () => {
  it("opposes the first two openings; nothing to oppose with fewer", () => {
    expect(duelOf(startDuel([]))).toBeNull();
    expect(duelOf(startDuel(["a"]))).toBeNull();
    const d = duelOf(startDuel(["a", "b", "c"]));
    expect(sortedSet([d?.left ?? "", d?.right ?? ""])).toEqual(["a", "b"]);
  });

  it("changes nothing before the first choice", () => {
    expect(orderOf(startDuel(["a", "b", "c"]))).toEqual(["a", "b", "c"]);
  });
});

describe("choose", () => {
  it("sorts two openings in one duel", () => {
    const s = choose(startDuel(["a", "b"]), "b");
    expect(duelOf(s)).toBeNull();
    expect(orderOf(s)).toEqual(["b", "a"]);
  });

  it("ignores an opening that is not on screen", () => {
    const s = startDuel(["a", "b", "c"]);
    expect(choose(s, "c")).toBe(s);
    const done = choose(startDuel(["a", "b"]), "a");
    expect(choose(done, "a")).toBe(done);
  });

  it("keeps the opening being placed on its side until it is placed", () => {
    const taste = names(9);
    let s = startDuel(shuffled(taste, rng(4)));
    while (duelOf(s)) {
      const id = s.current?.id;
      const before = duelOf(s);
      const next = answer(s, taste);
      const after = duelOf(next);
      if (after && next.current?.id === id) {
        if (before?.left === id) expect(after.left).toBe(id);
        else expect(after.right).toBe(id);
      }
      s = next;
    }
  });
});

describe("random orders", () => {
  it("ends sorted, within the announced number of duels, with a progress that only goes up", () => {
    for (let seed = 1; seed <= 120; seed++) {
      const rand = rng(seed);
      const n = 2 + Math.floor(rand() * 40);
      const taste = shuffled(names(n), rand);
      let s = startDuel(names(n));
      const { total } = progress(s);
      expect(total).toBeLessThanOrEqual(n * Math.ceil(Math.log2(n)));
      let duels = 0;
      let done = progress(s).done;
      expect(done).toBe(0);
      while (duelOf(s)) {
        s = answer(s, taste);
        duels++;
        const p = progress(s);
        expect(p.total).toBe(total);
        expect(p.done).toBeGreaterThan(done);
        done = p.done;
      }
      expect(done).toBe(total);
      expect(duels).toBeLessThanOrEqual(total);
      expect(orderOf(s)).toEqual(taste);
    }
  });

  it("stopped anywhere: same openings, every choice respected, the rest in its relative order", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const rand = rng(1000 + seed);
      const ids = names(2 + Math.floor(rand() * 14));
      const taste = shuffled(ids, rand);
      let s = startDuel(ids);
      const choices: Array<[string, string]> = [];
      for (;;) {
        const order = orderOf(s);
        expect(sortedSet(order)).toEqual(sortedSet(ids));
        for (const [win, lose] of choices) expect(order.indexOf(win)).toBeLessThan(order.indexOf(lose));
        const compared = new Set([...choices.flat(), s.sorted[0]]);
        for (const [i, id] of ids.entries()) if (!compared.has(id)) expect(order[i]).toBe(id);
        const d = duelOf(s);
        if (!d) break;
        const win = taste.indexOf(d.left) < taste.indexOf(d.right) ? d.left : d.right;
        choices.push([win, win === d.left ? d.right : d.left]);
        s = choose(s, win);
      }
    }
  });

  it("resumes exactly after a trip through JSON, at any point", () => {
    const taste = shuffled(names(12), rng(7));
    const full = play(startDuel(names(12)), taste);
    for (let stop = 0; stop < 40; stop++) {
      const saved: unknown = JSON.parse(JSON.stringify(play(startDuel(names(12)), taste, stop)));
      expect(isDuelState(saved)).toBe(true);
      expect(play(saved as DuelState, taste)).toEqual(full);
    }
  });

  it("undoes every choice, one by one, back to the start", () => {
    for (let seed = 1; seed <= 30; seed++) {
      const rand = rng(2000 + seed);
      const ids = names(2 + Math.floor(rand() * 12));
      const taste = shuffled(ids, rand);
      const states = [startDuel(ids)];
      while (duelOf(states.at(-1) as DuelState)) states.push(answer(states.at(-1) as DuelState, taste));
      let s = states.pop() as DuelState;
      while (states.length > 0) {
        s = undoChoice(s);
        expect(s).toEqual(states.pop());
      }
      expect(undoChoice(s)).toBe(s);
    }
  });
});

describe("reconcile", () => {
  const taste = ["e", "b", "d", "a", "c", "x", "y"];
  const done = () => settle(play(startDuel(["a", "b", "c", "d", "e"]), taste));

  it("returns the same state when the tier did not change", () => {
    const s = play(startDuel(["a", "b", "c", "d"]), taste, 2);
    expect(reconcile(s, ["a", "b", "c", "d"])).toBe(s);
  });

  it("asks only for the opening added to a tier already in order", () => {
    const s = reconcile(done(), ["e", "x", "b", "d", "a", "c"]);
    expect(s.current?.id).toBe("x");
    expect(orderOf(s)).toEqual(["e", "x", "b", "d", "a", "c"]);
    expect(s.sorted).toEqual(["e", "b", "d", "a", "c"]);
    expect(orderOf(play(s, taste))).toEqual(["e", "b", "d", "a", "c", "x"]);
  });

  it("drops a removed opening, placed or being placed", () => {
    expect(reconcile(done(), ["e", "d", "a", "c"]).sorted).toEqual(["e", "d", "a", "c"]);
    const s = play(startDuel(["a", "b", "c", "d", "e"]), taste, 3);
    const gone = s.current?.id as string;
    const left = ["a", "b", "c", "d", "e"].filter((id) => id !== gone);
    const r = reconcile(s, left);
    expect(r.current?.id).not.toBe(gone);
    expect(sortedSet(orderOf(r))).toEqual(left);
  });

  it("keeps what is known of the opening being placed when another one leaves", () => {
    // f is under c (the middle): only d and e are left to compare with.
    const f = choose(
      { ids: [..."abcdef"], sorted: [..."abcde"], current: { id: "f", lo: 0, hi: 5 }, past: [] },
      "c",
    );
    expect(f.current).toEqual({ id: "f", lo: 3, hi: 5 });
    expect(reconcile(f, [..."acdef"]).current).toEqual({ id: "f", lo: 2, hi: 4 });
    // Nothing left to compare it with: placed.
    const placed = reconcile(f, [..."abcf"]);
    expect(placed.current).toBeNull();
    expect(placed.sorted).toEqual([..."abcf"]);
  });

  it("leaves an opening moved by hand where it was put, and asks for it again", () => {
    const s = reconcile(done(), ["c", "e", "b", "d", "a"]);
    expect(s.current?.id).toBe("c");
    expect(orderOf(s)).toEqual(["c", "e", "b", "d", "a"]);
  });

  it("survives any change of the tier, at any point", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const rand = rng(3000 + seed);
      const pool = names(14);
      const order = shuffled(pool, rand);
      const before = pool.filter(() => rand() < 0.6);
      const after = (rand() < 0.5 ? pool : shuffled(pool, rand)).filter(() => rand() < 0.6);
      const s = play(startDuel(before), order, Math.floor(rand() * 20));
      const r = reconcile(s, after);
      expect(isDuelState(r)).toBe(true);
      // Nothing moves before the next choice… unless it respects a choice already made.
      expect(sortedSet(orderOf(r))).toEqual(sortedSet(after));
      const end = play(r, order);
      expect(sortedSet(orderOf(end))).toEqual(sortedSet(after));
      expect(orderOf(end)).toEqual(order.filter((id) => after.includes(id)));
    }
  });
});

describe("renameIds", () => {
  it("follows the catalogue's aliases, without duplicates", () => {
    const s = play(startDuel(["a", "b", "c"]), ["c", "b", "a"], 1);
    expect(renameIds(s, (id) => id)).toBe(s);
    const r = renameIds(s, (id) => (id === "a" ? "z" : id));
    expect(r.ids).toEqual(["z", "b", "c"]);
    expect(isDuelState(r)).toBe(true);
    const merged = renameIds(s, (id) => (id === "a" ? "b" : id));
    expect(merged.ids).toEqual(["b", "c"]);
    expect(isDuelState(merged)).toBe(true);
  });
});

describe("isDuelState", () => {
  it("refuses what could not be resumed", () => {
    const ok = startDuel(["a", "b", "c"]);
    expect(isDuelState(ok)).toBe(true);
    for (const bad of [
      null,
      {},
      { ...ok, ids: "abc" },
      { ...ok, ids: ["a", "a"] },
      { ...ok, sorted: ["z"] },
      { ...ok, sorted: ["a", "b"] },
      { ...ok, current: { id: "z", lo: 0, hi: 1 } },
      { ...ok, current: { id: "b", lo: 1, hi: 1 } },
      { ...ok, current: { id: "b", lo: 0, hi: 5 } },
      { ...ok, past: [{ id: 1 }] },
    ])
      expect(isDuelState(bad)).toBe(false);
  });
});
