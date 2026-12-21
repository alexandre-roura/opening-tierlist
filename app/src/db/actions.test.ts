import { beforeEach, describe, expect, it } from "vitest";
import { loadCatalog } from "../catalog/catalog";
import type { Catalog, Theme } from "../catalog/types";
import { MAX_TIERS, type TierColor } from "../domain/tiers";
import {
  addTier,
  deleteTier,
  ensureCurrent,
  getCatalog,
  move,
  moveTier,
  rank,
  recolorTier,
  redo,
  renameTier,
  setCatalog,
  skip,
  toggleFlag,
  undo,
  unrank,
} from "./actions";
import { db, HISTORY_LIMIT, type PlacementEntry } from "./db";

function theme(id: string, franchise = id): Theme {
  return {
    id,
    kind: "OP",
    anime: { title: `Anime ${id}`, titleFr: `Anime FR ${id}`, anilistId: 1, franchise, cover: "c" },
    song: { title: `Song ${id}`, artists: ["x"] },
    sequence: 1,
    year: 2000,
    video: { url: "v" },
    highlight: { start: 0, source: "default" },
    thumb: `thumb-${id}`,
    popularity: { anilist: 1, score: 1 },
    wave: 1,
  };
}

const ids = Array.from({ length: 12 }, (_, i) => `T${String(i).padStart(2, "0")}-OP1`);
const fixture = (): Catalog => ({
  schemaVersion: 1,
  generatedAt: "x",
  waves: [1],
  aliases: { "old-id": "T00-OP1" },
  themes: ids.map((id) => theme(id)),
});

async function state() {
  return {
    placements: await db.placements.toArray(),
    skipped: await db.skipped.toArray(),
    queue: await db.meta.get("queue"),
  };
}

beforeEach(async () => {
  await db.delete();
  await db.open();
  setCatalog(loadCatalog(fixture()));
});

describe("unseen series", () => {
  // T00–T03 seen, T04 classic, the rest from series nobody saw.
  const marked = (): Catalog => ({
    ...fixture(),
    themes: ids.map((id, i) =>
      i < 4
        ? { ...theme(id), franchiseSeenBy: ["Alex"] }
        : i === 4
          ? { ...theme(id), classic: true }
          : theme(id),
    ),
  });
  const kept = new Set(ids.slice(0, 5));

  it("« Classiques seulement » (the default): the queue never draws the others", async () => {
    setCatalog(loadCatalog(marked()));
    const drawn: string[] = [];
    for (let i = 0; i < 5; i++) {
      const cur = (await ensureCurrent()) as string;
      drawn.push(cur);
      await rank(cur, "B");
    }
    expect(new Set(drawn)).toEqual(kept);
    expect(await ensureCurrent()).toBeNull();
  });

  it("an opening left out by the setting is drawn again; « Toutes » brings the others back", async () => {
    setCatalog(loadCatalog(marked()));
    await db.settings.put({ key: "unseen", value: "all" });
    await db.meta.put({
      key: "queue",
      value: { seed: 1, draws: 0, current: "T09-OP1", lastFranchise: null },
    });
    expect(await ensureCurrent()).toBe("T09-OP1");
    await db.settings.put({ key: "unseen", value: "classics" });
    expect(kept.has((await ensureCurrent()) as string)).toBe(true);
  });
});

describe("rank", () => {
  it("appends at end of tier and advances queue", async () => {
    const cur = (await ensureCurrent()) as string;
    await rank(cur, "S");
    const p = await db.placements.get(cur);
    expect(p?.tier).toBe("S");
    expect(p?.snapshot).toEqual({ song: `Song ${cur}`, anime: `Anime FR ${cur}`, thumb: `thumb-${cur}` });
    const q = (await db.meta.get("queue"))?.value;
    expect(q?.current).not.toBe(cur);
    expect(q?.current).not.toBeNull();
    expect(q?.draws).toBe(1);
    const h = await db.history.toArray();
    expect(h).toHaveLength(1);
    expect(h[0]?.kind).toBe("rank");
  });

  it("index inserts between existing tiles", async () => {
    const a = (await ensureCurrent()) as string;
    await rank(a, "S");
    const b = (await ensureCurrent()) as string;
    await rank(b, "S");
    const c = (await ensureCurrent()) as string;
    await rank(c, "S", 1);
    const rows = (await db.placements.where("tier").equals("S").toArray()).sort((x, y) =>
      x.order < y.order ? -1 : 1,
    );
    expect(rows.map((r) => r.themeId)).toEqual([a, c, b]);
  });
});

describe("rank from the Liste", () => {
  it("another opening than the current one: ranked, the queue stays; undo and redo", async () => {
    const current = await ensureCurrent();
    const id = getCatalog().themes.find((t) => t.id !== current)?.id as string;
    await db.skipped.put({ themeId: id, atRanked: 0, seq: 0 });
    const queue = (await db.meta.get("queue"))?.value;
    await expect(rank(id, "A")).rejects.toThrow("not the current theme");
    await rank(id, "A", undefined, true);
    expect((await db.placements.get(id))?.tier).toBe("A");
    expect(await db.skipped.count()).toBe(0);
    expect((await db.meta.get("queue"))?.value).toEqual(queue);
    await undo();
    expect(await db.placements.get(id)).toBeUndefined();
    expect(await db.skipped.get(id)).toBeDefined();
    expect((await redo())?.kind).toBe("rank");
    expect((await db.placements.get(id))?.tier).toBe("A");
    expect((await db.meta.get("queue"))?.value).toEqual(queue);
  });

  it("the current opening: the next one is drawn, as in the game; never a ranked one", async () => {
    const current = (await ensureCurrent()) as string;
    await rank(current, "A", undefined, true);
    expect((await db.meta.get("queue"))?.value.current).not.toBe(current);
    await expect(rank(current, "B", undefined, true)).rejects.toThrow("not the current theme");
  });
});

describe("unrank", () => {
  it("back among the openings to rank, with its mark; undo and redo", async () => {
    const id = (await ensureCurrent()) as string;
    await rank(id, "A");
    await toggleFlag(id);
    const before = await db.placements.get(id);
    expect(await unrank(id)).toBe(true);
    expect(await db.placements.get(id)).toBeUndefined();
    expect(await db.flags.count()).toBe(0);
    await undo();
    expect(await db.placements.get(id)).toEqual(before);
    expect(await db.flags.get(id)).toBeDefined();
    expect((await redo())?.kind).toBe("move");
    expect(await db.placements.get(id)).toBeUndefined();
    expect(await db.flags.count()).toBe(0);
    expect(await unrank(id)).toBe(false);
  });

  it("everything was ranked: it is the one to rank now, and undo and redo agree", async () => {
    let last = "";
    for (let id = await ensureCurrent(); id; id = await ensureCurrent()) {
      await rank(id, "A");
      last = id;
    }
    const current = async () => (await db.meta.get("queue"))?.value.current;
    await unrank(last);
    expect(await current()).toBe(last);
    await undo();
    expect(await current()).toBeNull();
    await redo();
    expect(await current()).toBe(last);
  });
});

describe("move", () => {
  it("keeps queue untouched", async () => {
    const a = (await ensureCurrent()) as string;
    await rank(a, "S");
    const before = (await db.meta.get("queue"))?.value;
    await move(a, "B", 0);
    expect((await db.meta.get("queue"))?.value).toEqual(before);
    expect((await db.placements.get(a))?.tier).toBe("B");
  });
});

describe("skip", () => {
  it("stores atRanked and advances", async () => {
    const a = (await ensureCurrent()) as string;
    const b = (await ensureCurrent()) as string;
    expect(a).toBe(b);
    await skip(a);
    expect(await db.skipped.get(a)).toEqual({ themeId: a, atRanked: 0, seq: 0 });
    const q = (await db.meta.get("queue"))?.value;
    expect(q?.current).not.toBe(a);
    expect(q?.draws).toBe(1);
  });
});

describe("undo", () => {
  it("reverts rank, move and skip exactly", async () => {
    const a = (await ensureCurrent()) as string;
    let before = await state();
    await rank(a, "S");
    await undo();
    expect(await state()).toEqual(before);

    await rank(a, "S");
    before = await state();
    await move(a, "C", 0);
    await undo();
    expect(await state()).toEqual(before);

    const cur = (await ensureCurrent()) as string;
    before = await state();
    await skip(cur);
    await undo();
    expect(await state()).toEqual(before);
  });

  it("restores a skip entry removed by rank", async () => {
    const a = (await ensureCurrent()) as string;
    await skip(a);
    // the skipped theme comes back as the current one, then is ranked
    const q = (await db.meta.get("queue"))?.value;
    await db.meta.put({ key: "queue", value: { ...(q as NonNullable<typeof q>), current: a } });
    const before = await state();
    await rank(a, "A");
    expect(await db.skipped.get(a)).toBeUndefined();
    await undo();
    expect(await state()).toEqual(before);
  });

  it("multi-level", async () => {
    const initial = await (async () => {
      await ensureCurrent();
      return state();
    })();
    const a = (await ensureCurrent()) as string;
    await rank(a, "S");
    const b = (await ensureCurrent()) as string;
    await skip(b);
    await move(a, "D", 0);
    await undo();
    await undo();
    await undo();
    expect(await state()).toEqual(initial);
  });

  it("no-op on empty history", async () => {
    await expect(undo()).resolves.toBeNull();
  });
});

describe("history", () => {
  it("capped at 30", async () => {
    const a = (await ensureCurrent()) as string;
    await rank(a, "S");
    for (let i = 0; i < 35; i++) await move(a, i % 2 ? "A" : "B", 0);
    const h = await db.history.toArray();
    expect(h).toHaveLength(HISTORY_LIMIT);
    expect(h.some((e) => e.kind === "rank")).toBe(false);
    expect(Math.min(...h.map((e) => e.id as number))).toBe(7);
  });

  it("trimming drops the oldest entry; a tier deletion still in history undoes whole", async () => {
    const a = (await ensureCurrent()) as string;
    await rank(a, "A");
    const b = (await ensureCurrent()) as string;
    await rank(b, "B");
    // history: rank a, rank b, then the deletion of A (a goes to B)
    await deleteTier("A");
    const withA = await db.history.count();
    for (let i = 0; i < HISTORY_LIMIT - withA; i++) await move(b, i % 2 ? "C" : "D", 0);
    expect(await db.history.count()).toBe(HISTORY_LIMIT);
    const oldest = await db.history.orderBy("id").first();
    expect(oldest?.kind).toBe("rank");
    await move(b, "S", 0);
    const h = await db.history.orderBy("id").toArray();
    expect(h).toHaveLength(HISTORY_LIMIT);
    expect(h.some((e) => e.id === oldest?.id)).toBe(false);
    expect(h.filter((e) => e.kind === "tier-delete")).toHaveLength(1);
    // undo every move: the next undo is the deletion, which brings back A and its tile
    for (let i = 0; i < HISTORY_LIMIT - withA + 1; i++) await undo();
    expect((await db.history.orderBy("id").last())?.kind).toBe("tier-delete");
    await undo();
    expect((await db.tiers.get("A"))?.label).toBe("A");
    expect((await db.placements.get(a))?.tier).toBe("A");
    expect((await db.placements.get(b))?.tier).toBe("B");
  });
});

describe("ensureCurrent", () => {
  it("survives reopen", async () => {
    const cur = await ensureCurrent();
    db.close();
    await db.open();
    expect(await ensureCurrent()).toBe(cur);
  });

  it("is safe when called concurrently", async () => {
    const [x, y] = await Promise.all([ensureCurrent(), ensureCurrent()]);
    expect(x).toBe(y);
  });

  it("clears history when migrating, re-keying the placement", async () => {
    const snapshot = { song: "s", anime: "a", thumb: "t" };
    await db.placements.put({ themeId: "old-id", tier: "A", order: "a0", snapshot });
    const entry: PlacementEntry = {
      at: 1,
      kind: "move",
      themeId: "old-id",
      before: null,
      after: null,
      queueBefore: { seed: 1, draws: 0, current: null, lastFranchise: null },
      skippedBefore: null,
    };
    await db.history.add(entry);
    await ensureCurrent();
    expect(await db.history.count()).toBe(0);
    expect((await db.placements.get("T00-OP1"))?.tier).toBe("A");
  });

  it("alias collision: existing target wins", async () => {
    const snapshot = { song: "s", anime: "a", thumb: "t" };
    await db.placements.put({ themeId: "old-id", tier: "A", order: "a0", snapshot });
    await db.placements.put({ themeId: "T00-OP1", tier: "S", order: "a0", snapshot });
    await ensureCurrent();
    expect(await db.placements.get("old-id")).toBeUndefined();
    expect((await db.placements.get("T00-OP1"))?.tier).toBe("S");
  });

  it("migrates skipped entries", async () => {
    await db.skipped.put({ themeId: "old-id", atRanked: 3 });
    await ensureCurrent();
    expect(await db.skipped.get("old-id")).toBeUndefined();
    expect(await db.skipped.get("T00-OP1")).toEqual({ themeId: "T00-OP1", atRanked: 3 });
  });

  it("migrates ratings; on a collision the target's own notes win", async () => {
    await db.ratings.put({ themeId: "old-id", scores: { 1: 4, 2: 3 } });
    await ensureCurrent();
    expect(await db.ratings.get("old-id")).toBeUndefined();
    expect(await db.ratings.get("T00-OP1")).toEqual({ themeId: "T00-OP1", scores: { 1: 4, 2: 3 } });

    await db.ratings.put({ themeId: "old-id", scores: { 1: 1 } });
    await ensureCurrent();
    expect(await db.ratings.get("old-id")).toBeUndefined();
    expect((await db.ratings.get("T00-OP1"))?.scores).toEqual({ 1: 4, 2: 3 });
  });

  it("a « à revoir » mark follows its opening; an existing one wins", async () => {
    await db.flags.put({ themeId: "old-id", at: 1 });
    await ensureCurrent();
    expect(await db.flags.toArray()).toEqual([{ themeId: "T00-OP1", at: 1 }]);
    await db.flags.put({ themeId: "old-id", at: 2 });
    await ensureCurrent();
    expect(await db.flags.toArray()).toEqual([{ themeId: "T00-OP1", at: 1 }]);
  });

  it("migrates reports; on a collision the latest one stays", async () => {
    const r = { type: "video", auto: false } as const;
    await db.reports.bulkPut([
      { ...r, themeId: "old-id", at: 5 },
      { ...r, themeId: "T00-OP1", at: 2 },
      { ...r, themeId: "old-id", type: "clip", at: 1 },
      { ...r, themeId: "T00-OP1", type: "clip", at: 3 },
    ]);
    await ensureCurrent();
    expect((await db.reports.toArray()).map((x) => [x.themeId, x.type, x.at])).toEqual([
      ["T00-OP1", "clip", 3],
      ["T00-OP1", "video", 5],
    ]);
  });

  it("migrates an aliased current", async () => {
    await db.meta.put({ key: "queue", value: { seed: 1, draws: 0, current: "old-id", lastFranchise: null } });
    expect(await ensureCurrent()).toBe("T00-OP1");
  });

  it("migrates aliased placement", async () => {
    const snapshot = { song: "s", anime: "a", thumb: "t" };
    await db.placements.put({ themeId: "old-id", tier: "A", order: "a0", snapshot });
    await ensureCurrent();
    expect(await db.placements.get("old-id")).toBeUndefined();
    expect((await db.placements.get("T00-OP1"))?.tier).toBe("A");
  });
});

describe("hardening", () => {
  it("rank of an unknown, unplaced theme throws and writes nothing", async () => {
    await ensureCurrent();
    await expect(rank("ghost", "S")).rejects.toThrow();
    expect(await db.placements.get("ghost")).toBeUndefined();
    expect(await db.history.count()).toBe(0);
  });

  it("rank and skip of a theme that is not the current one throw and write nothing", async () => {
    const cur = (await ensureCurrent()) as string;
    const other = cur === "T01-OP1" ? "T02-OP1" : "T01-OP1";
    const before = await state();
    await expect(rank(other, "S")).rejects.toThrow();
    await expect(skip(other)).rejects.toThrow();
    expect(await state()).toEqual(before);
    expect(await db.history.count()).toBe(0);
  });

  it("move resolves to true when it moved, false (no write, no history) for an unplaced theme", async () => {
    const a = (await ensureCurrent()) as string;
    await rank(a, "S");
    expect(await move(a, "B", 0)).toBe(true);
    const history = await db.history.count();
    // Never the one just ranked: the draw is random.
    const unplaced = ids.find((id) => id !== a) as string;
    expect(await move(unplaced, "B", 0)).toBe(false);
    expect(await db.placements.get(unplaced)).toBeUndefined();
    expect(await db.history.count()).toBe(history);
  });

  it("move of an uncatalogued theme keeps its snapshot", async () => {
    await ensureCurrent();
    const snapshot = { song: "s", anime: "a", thumb: "t" };
    await db.placements.put({ themeId: "ghost", tier: "A", order: "a0", snapshot });
    await move("ghost", "B", 0);
    expect((await db.placements.get("ghost"))?.snapshot).toEqual(snapshot);
  });

  it("rank without index appends at the end of a non-empty tier", async () => {
    const a = (await ensureCurrent()) as string;
    await rank(a, "S");
    const b = (await ensureCurrent()) as string;
    await rank(b, "S");
    const c = (await ensureCurrent()) as string;
    await rank(c, "S");
    const rows = (await db.placements.where("tier").equals("S").toArray()).sort((x, y) =>
      x.order < y.order ? -1 : 1,
    );
    expect(rows.map((r) => r.themeId)).toEqual([a, b, c]);
  });

  it("undo of a move keeps an existing skip entry", async () => {
    const a = (await ensureCurrent()) as string;
    await rank(a, "S");
    await db.skipped.put({ themeId: a, atRanked: 0 });
    await move(a, "B", 0);
    await undo();
    expect(await db.skipped.get(a)).toEqual({ themeId: a, atRanked: 0 });
  });
});

const sortedTiers = async () => (await db.tiers.toArray()).sort((a, b) => (a.order < b.order ? -1 : 1));
const idsIn = async (tier: string) =>
  (await db.placements.where("tier").equals(tier).toArray())
    .sort((a, b) => (a.order < b.order ? -1 : 1))
    .map((p) => p.themeId);

describe("tiers", () => {
  it("starts with S, A, B, C, D", async () => {
    expect((await sortedTiers()).map((t) => t.id)).toEqual(["S", "A", "B", "C", "D"]);
  });

  it("addTier appends a tier at the end and returns its id", async () => {
    const id = await addTier("E", "violet");
    const tiers = await sortedTiers();
    expect(tiers.map((t) => t.id)).toEqual(["S", "A", "B", "C", "D", id]);
    expect(tiers[5]).toMatchObject({ label: "E", color: "violet" });
    expect(["S", "A", "B", "C", "D"]).not.toContain(id);
  });

  it("10 tiers at most", async () => {
    for (let i = 0; i < MAX_TIERS - 5; i++) await addTier(`T${i}`, "grey");
    expect(await db.tiers.count()).toBe(10);
    await expect(addTier("Trop", "grey")).rejects.toThrow();
    expect(await db.tiers.count()).toBe(10);
  });

  it("renameTier trims, refuses an empty or too long label", async () => {
    await renameTier("S", "  Dieu  ");
    expect((await db.tiers.get("S"))?.label).toBe("Dieu");
    await expect(renameTier("S", "   ")).rejects.toThrow();
    await expect(renameTier("S", "")).rejects.toThrow();
    await expect(renameTier("S", "x".repeat(13))).rejects.toThrow();
    await renameTier("S", "x".repeat(12));
    expect((await db.tiers.get("S"))?.label).toBe("x".repeat(12));
    await expect(addTier(" ", "grey")).rejects.toThrow();
  });

  it("addTier and recolorTier refuse a colour outside the palette", async () => {
    await expect(addTier("X", "magenta" as TierColor)).rejects.toThrow();
    await expect(recolorTier("A", "magenta" as TierColor)).rejects.toThrow();
    expect(await db.tiers.count()).toBe(5);
    expect((await db.tiers.get("A"))?.color).toBe("orange");
  });

  it("recolorTier and moveTier are direct edits, not in history", async () => {
    await recolorTier("A", "teal");
    expect((await db.tiers.get("A"))?.color).toBe("teal");
    await moveTier("D", 0);
    expect((await sortedTiers()).map((t) => t.id)).toEqual(["D", "S", "A", "B", "C"]);
    await moveTier("D", 4);
    expect((await sortedTiers()).map((t) => t.id)).toEqual(["S", "A", "B", "C", "D"]);
    await moveTier("S", 2);
    expect((await sortedTiers()).map((t) => t.id)).toEqual(["A", "B", "S", "C", "D"]);
    expect(await db.history.count()).toBe(0);
  });

  it("deleteTier moves its tiles to the end of the next tier", async () => {
    const a = (await ensureCurrent()) as string;
    await rank(a, "A");
    const b = (await ensureCurrent()) as string;
    await rank(b, "A");
    const c = (await ensureCurrent()) as string;
    await rank(c, "B");
    await deleteTier("A");
    expect(await db.tiers.get("A")).toBeUndefined();
    expect(await idsIn("B")).toEqual([c, a, b]);
  });

  it("deleteTier of the last tier moves its tiles to the end of the previous one", async () => {
    const a = (await ensureCurrent()) as string;
    await rank(a, "D");
    const c = (await ensureCurrent()) as string;
    await rank(c, "C");
    await deleteTier("D");
    expect(await idsIn("C")).toEqual([c, a]);
  });

  it("deleteTier then undo restores the tier and the placements", async () => {
    const a = (await ensureCurrent()) as string;
    await rank(a, "A");
    const b = (await ensureCurrent()) as string;
    await rank(b, "B");
    await renameTier("A", "Top");
    const before = { ...(await state()), tiers: await sortedTiers() };
    await deleteTier("A");
    const h = await db.history.orderBy("id").last();
    expect(h?.kind).toBe("tier-delete");
    const undone = await undo();
    expect(undone?.kind).toBe("tier-delete");
    expect({ ...(await state()), tiers: await sortedTiers() }).toEqual(before);
    // the next undo is the rank of b
    await undo();
    expect(await db.placements.get(b)).toBeUndefined();
  });

  it("the last remaining tier cannot be deleted", async () => {
    for (const id of ["S", "A", "B", "C"]) await deleteTier(id);
    await expect(deleteTier("D")).rejects.toThrow();
    expect((await db.tiers.toArray()).map((t) => t.id)).toEqual(["D"]);
  });

  it("rank or move into a deleted tier throws and writes nothing", async () => {
    const a = (await ensureCurrent()) as string;
    await rank(a, "A");
    await deleteTier("B");
    const before = await state();
    await expect(move(a, "B", 0)).rejects.toThrow();
    const b = (await ensureCurrent()) as string;
    await expect(rank(b, "B")).rejects.toThrow();
    expect(await state()).toEqual(before);
  });

  it("deleteTier of an unknown tier throws", async () => {
    await expect(deleteTier("nope")).rejects.toThrow();
  });
});
