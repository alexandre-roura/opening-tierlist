import { beforeEach, describe, expect, it } from "vitest";
import { loadCatalog } from "../catalog/catalog";
import type { Catalog, Theme } from "../catalog/types";
import { ensureCurrent, playNow, rank, setCatalog, skip, undo } from "./actions";
import { exportBackup, parseBackup, restoreBackup } from "./backup";
import { db, HISTORY_LIMIT } from "./db";

function theme(id: string): Theme {
  return {
    id,
    kind: "OP",
    anime: { title: `Anime ${id}`, anilistId: 1, franchise: id, cover: "c" },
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

const ids = ["T0", "T1", "T2", "T3", "T4", "T5"];
const catalogOf = (kept: string[]): Catalog => ({
  schemaVersion: 1,
  generatedAt: "x",
  waves: [1],
  aliases: {},
  themes: kept.map(theme),
});

const state = async () => ({
  placements: await db.placements.toArray(),
  skipped: await db.skipped.toArray(),
  queue: (await db.meta.get("queue"))?.value,
  history: await db.history.toArray(),
});
const currentId = async () => (await db.meta.get("queue"))?.value.current;
/** An opening that is not the current one. */
const otherThan = (...not: string[]) => ids.find((id) => !not.includes(id)) as string;

beforeEach(async () => {
  await db.delete();
  await db.open();
  setCatalog(loadCatalog(catalogOf(ids)));
});

describe("playNow", () => {
  it("becomes the current opening; the one that was playing goes back to the queue, not skipped", async () => {
    const was = (await ensureCurrent()) as string;
    const before = await state();
    const id = otherThan(was);
    expect(await playNow(id)).toBe("started");
    const after = await state();
    expect(after.queue).toEqual({ ...before.queue, current: id });
    expect(after.skipped).toEqual([]);
    expect(after.placements).toEqual([]);

    // Still drawn later: ranking everything that comes ends with every opening ranked.
    for (let cur = await currentId(); cur; cur = await currentId()) await rank(cur, "S");
    expect((await db.placements.toArray()).map((p) => p.themeId).sort()).toEqual(ids);
  });

  it("undo puts the previous opening back", async () => {
    const was = (await ensureCurrent()) as string;
    const before = await state();
    await playNow(otherThan(was));
    expect((await undo())?.kind).toBe("play");
    expect(await state()).toEqual(before);
  });

  it("a skipped opening loses its skip; undo restores it", async () => {
    const skipped = (await ensureCurrent()) as string;
    await skip(skipped);
    const before = await state();
    expect(await playNow(skipped)).toBe("started");
    expect(await db.skipped.count()).toBe(0);
    await undo();
    expect(await state()).toEqual(before);
  });

  it("undoes in order with the rank that followed", async () => {
    const was = (await ensureCurrent()) as string;
    const id = otherThan(was);
    await playNow(id);
    await rank(id, "A");
    await undo();
    expect(await currentId()).toBe(id);
    expect(await db.placements.count()).toBe(0);
    await undo();
    expect(await currentId()).toBe(was);
  });

  it("the current opening: nothing is written", async () => {
    const cur = (await ensureCurrent()) as string;
    const before = await state();
    expect(await playNow(cur)).toBe("current");
    expect(await state()).toEqual(before);
  });

  it("a ranked opening, or one out of the catalogue: refused, nothing is written", async () => {
    const ranked = (await ensureCurrent()) as string;
    await rank(ranked, "S");
    const gone = otherThan(ranked, (await currentId()) as string);
    setCatalog(loadCatalog(catalogOf(ids.filter((id) => id !== gone))));
    const before = await state();
    expect(await playNow(ranked)).toBe("refused");
    expect(await playNow(gone)).toBe("refused");
    expect(await state()).toEqual(before);
  });

  it("once played, then removed from the catalogue: another one is drawn", async () => {
    const id = otherThan((await ensureCurrent()) as string);
    await playNow(id);
    setCatalog(loadCatalog(catalogOf(ids.filter((x) => x !== id))));
    const next = await ensureCurrent();
    expect(next).not.toBeNull();
    expect(next).not.toBe(id);
  });

  it("history stays capped", async () => {
    await ensureCurrent();
    for (let i = 0; i < HISTORY_LIMIT + 5; i++) {
      await playNow(otherThan((await currentId()) as string));
    }
    expect(await db.history.count()).toBe(HISTORY_LIMIT);
  });

  it("survives an export and an import, undo included", async () => {
    const was = (await ensureCurrent()) as string;
    await playNow(otherThan(was));
    const parsed = parseBackup(JSON.stringify(await exportBackup()));
    expect(parsed).not.toBeNull();
    await restoreBackup(parsed as NonNullable<typeof parsed>);
    await undo();
    expect(await currentId()).toBe(was);
  });
});
