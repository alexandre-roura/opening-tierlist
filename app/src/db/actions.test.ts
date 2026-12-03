import { beforeEach, describe, expect, it } from "vitest";
import { loadCatalog } from "../catalog/catalog";
import type { Catalog, Theme } from "../catalog/types";
import { ensureCurrent, move, rank, setCatalog, skip, undo } from "./actions";
import { db, HISTORY_LIMIT } from "./db";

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
    expect(await db.skipped.get(a)).toEqual({ themeId: a, atRanked: 0 });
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
    // rank the skipped theme directly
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
    await db.history.add({
      at: 1,
      kind: "move",
      themeId: "old-id",
      before: null,
      after: null,
      queueBefore: { seed: 1, draws: 0, current: null, lastFranchise: null },
      skippedBefore: null,
    });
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
