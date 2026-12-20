import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadCatalog } from "../catalog/catalog";
import type { Theme } from "../catalog/types";
import { ensureCurrent, move, rank, setCatalog, undo, unrank } from "./actions";
import { type Backup, exportBackup, parseBackup, replaceWithBackup, restoreBackup } from "./backup";
import { db } from "./db";
import { mergeWithBackup } from "./merge";

const theme = (id: string): Theme => ({
  id,
  kind: "OP",
  anime: { title: id, titleFr: id, anilistId: 1, franchise: id, cover: "c" },
  song: { title: id, artists: ["x"] },
  sequence: 1,
  year: 2000,
  video: { url: "v" },
  highlight: { start: 0, source: "default" },
  thumb: "t",
  popularity: { anilist: 1, score: 1 },
  wave: 1,
});

const NOW = new Date("2026-12-19T10:00:00Z");
const snapshot = async () => parseBackup(JSON.stringify(await exportBackup(NOW))) as Backup;
const tierOf = async (id: string) => (await db.placements.get(id))?.tier;
const current = async () => (await db.meta.get("queue"))?.value.current;
const rankNext = async (tier: string) => {
  const id = (await ensureCurrent()) as string;
  await rank(id, tier);
  return id;
};

beforeEach(async () => {
  await db.delete();
  await db.open();
  setCatalog(
    loadCatalog({
      schemaVersion: 1,
      generatedAt: "x",
      waves: [1],
      aliases: {},
      themes: Array.from({ length: 8 }, (_, i) => theme(`T${i}-OP1`)),
    }),
  );
});

describe("mergeWithBackup", () => {
  it("two devices of one tier list: both sides' gestures, then Annuler gives the exact state back", async () => {
    const x = await rankNext("S");
    const shared = await snapshot();
    await move(x, "B", 0);
    const y = await rankNext("A");
    const other = await snapshot();

    await replaceWithBackup(shared);
    const z = await rankNext("C");
    const local = await snapshot();
    const { before, result } = await mergeWithBackup(other);
    expect(result).toMatchObject({ changed: true, moved: 1 });
    expect(await tierOf(x)).toBe("B");
    // The queue is seeded: both devices may well have been given the same opening; the last gesture wins.
    expect(await tierOf(y)).toBe(y === z ? "C" : "A");
    expect(await db.history.count()).toBe(0);
    expect(await undo()).toBeNull();

    await restoreBackup(before);
    expect(await snapshot()).toEqual(local);
  });

  it("taken out of the tier list on one device: taken out on the other, unless ranked again since", async () => {
    const x = await rankNext("S");
    const shared = await snapshot();
    await unrank(x);
    const other = await snapshot();
    await replaceWithBackup(shared);
    const { result } = await mergeWithBackup(other);
    expect(result).toMatchObject({ changed: true, removed: 1 });
    expect(await tierOf(x)).toBeUndefined();

    await replaceWithBackup(other);
    await rank(x, "B", undefined, true);
    const again = await snapshot();
    await replaceWithBackup(shared);
    await mergeWithBackup(again);
    expect(await tierOf(x)).toBe("B");
  });

  it("the opening being played goes on, unless the other side ranked it", async () => {
    const x = await rankNext("S");
    const shared = await snapshot();
    const playing = await current();
    await rankNext("A");
    const other = await snapshot();

    await replaceWithBackup(shared);
    await mergeWithBackup({
      ...shared,
      placements: shared.placements.map((p) => ({ ...p, themeId: "gone" })),
    });
    expect(await current()).toBe(playing);
    await mergeWithBackup(other);
    expect(await tierOf(playing as string)).toBe("A");
    expect(await current()).not.toBe(playing);
    expect([x, playing]).not.toContain(await current());
  });

  it("nothing new: nothing is written, the undo history stays", async () => {
    await rankNext("S");
    const local = await snapshot();
    const put = vi.spyOn(db.placements, "bulkPut");
    expect((await mergeWithBackup(local)).result.changed).toBe(false);
    expect(put).not.toHaveBeenCalled();
    put.mockRestore();
    expect(await snapshot()).toEqual(local);
    expect(await undo()).not.toBeNull();
  });

  it("a failure half-way leaves everything as it was", async () => {
    await rankNext("S");
    const local = await snapshot();
    const fail = vi.spyOn(db.ratings, "bulkPut").mockRejectedValueOnce(new Error("quota"));
    const p = { themeId: "y", tier: "S", order: "a0", snapshot: { song: "y", anime: "y", thumb: "t" } };
    await expect(mergeWithBackup({ ...local, placements: [p] })).rejects.toThrow("quota");
    fail.mockRestore();
    expect(await snapshot()).toEqual(local);
  });
});
