import { beforeEach, describe, expect, it } from "vitest";
import { loadCatalog } from "../catalog/catalog";
import type { Catalog, Theme } from "../catalog/types";
import { isThemeRow, latestByTheme } from "../domain/journal";
import {
  addTier,
  deleteTier,
  ensureCurrent,
  keep,
  move,
  moveTier,
  playNow,
  rank,
  redo,
  renameTier,
  setCatalog,
  skip,
  toggleFlag,
  undo,
} from "./actions";
import {
  exportBackup,
  parseBackup,
  replaceWithBackup,
  restoreBackup,
  restoreProgress,
  wipeProgress,
} from "./backup";
import { db, HISTORY_LIMIT } from "./db";
import { readRedo } from "./redo";

const theme = (id: string): Theme => ({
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
});
const ids = (n: number) => Array.from({ length: n }, (_, i) => `T${String(i).padStart(2, "0")}-OP1`);
const catalogOf = (themes: string[], aliases: Record<string, string> = {}): Catalog => ({
  schemaVersion: 1,
  generatedAt: "x",
  waves: [1],
  aliases,
  themes: themes.map(theme),
});

/** All the user sees, and the next opening. */
const state = async () => ({
  tiers: await db.tiers.toArray(),
  placements: await db.placements.toArray(),
  skipped: await db.skipped.toArray(),
  queue: await db.meta.get("queue"),
});
const current = async () => (await db.meta.get("queue"))?.value.current as string;

async function rankNext(tier: string, index?: number): Promise<string> {
  const id = (await ensureCurrent()) as string;
  await rank(id, tier, index);
  return id;
}

beforeEach(async () => {
  await db.delete();
  await db.open();
  setCatalog(loadCatalog(catalogOf(ids(40))));
  await ensureCurrent();
});

describe("redo", () => {
  it("puts back exactly what each action had written, through several undos and redos", async () => {
    const states = [await state()];
    const step = async (action: () => Promise<unknown>) => {
      await action();
      states.push(await state());
    };
    const first = await current();
    await step(() => rank(first, "S"));
    await step(async () => rank(await current(), "S", 0));
    await step(async () => skip(await current()));
    await step(() => move(first, "S", 0));
    await step(() => move(first, "B", 0));
    await step(() => deleteTier("S"));
    await step(async () => rank(await current(), "A", 0));

    const last = states.length - 1;
    for (let i = last - 1; i >= 0; i--) {
      await undo();
      expect(await state()).toEqual(states[i]);
    }
    for (let i = 1; i <= last; i++) {
      await redo();
      expect(await state()).toEqual(states[i]);
    }
    expect(await redo()).toBeNull();
    // back and forth in the middle
    for (const i of [last - 1, last - 2, last - 3]) {
      await undo();
      expect(await state()).toEqual(states[i]);
    }
    await redo();
    await undo();
    await redo();
    await redo();
    expect(await state()).toEqual(states[last - 1]);
  });

  it("gives back a skip entry the rank had used up, then takes it again", async () => {
    const id = await current();
    await db.skipped.put({ themeId: id, atRanked: 0, seq: 0 });
    await rank(id, "A");
    await undo();
    await redo();
    expect(await db.skipped.get(id)).toBeUndefined();
    await undo();
    expect(await db.skipped.get(id)).toMatchObject({ atRanked: 0 });
  });

  it("any new action empties the stack; an edit of the tiers does not", async () => {
    const actions = [
      () => rankNext("B"),
      async () => skip(await current()),
      async () => move((await db.placements.toCollection().first())?.themeId as string, "C", 0),
      () => deleteTier("D"),
    ];
    await rankNext("S");
    for (const action of actions) {
      await rankNext("S");
      await undo();
      await renameTier("A", "Top");
      expect(await readRedo()).toHaveLength(1);
      await action();
      expect(await readRedo()).toEqual([]);
      expect(await redo()).toBeNull();
    }
  });

  it("survives a reload, and never outgrows the history", async () => {
    for (let i = 0; i < HISTORY_LIMIT + 2; i++) await rankNext("A");
    const before = await state();
    while (await undo());
    expect(await readRedo()).toHaveLength(HISTORY_LIMIT);
    db.close();
    await db.open();
    await ensureCurrent();
    while (await redo());
    expect(await state()).toEqual(before);
    expect(await db.history.count()).toBe(HISTORY_LIMIT);
  });

  it("is safe when called concurrently", async () => {
    await rankNext("S");
    await rankNext("S");
    const before = await state();
    await undo();
    await undo();
    await Promise.all([redo(), redo(), redo()]);
    expect(await state()).toEqual(before);
  });

  it("journal: new rows of the same kind, that count; undoing the redo cancels them", async () => {
    const id = await rankNext("S");
    const placed = await db.placements.get(id);
    await undo();
    await redo();
    const rows = await db.journal.orderBy("at").toArray();
    expect(rows.map((r) => r.kind)).toEqual(["rank", "undo", "rank"]);
    expect(new Set(rows.map((r) => r.action)).size).toBe(3);
    expect(rows[2]?.at).toBeGreaterThan(rows[1]?.at as number);
    expect(rows[2]).toMatchObject({ from: null, to: { tier: "S", placedAt: placed?.placedAt } });
    expect(rows[2]?.undoes).toBeUndefined();
    expect(latestByTheme(rows).get(id)?.to?.tier).toBe("S");
    expect((await db.history.toCollection().last())?.action).toBe(rows[2]?.action);

    await undo();
    const after = await db.journal.orderBy("at").toArray();
    expect(after.at(-1)).toMatchObject({ kind: "undo", undoes: rows[2]?.action });
    expect(latestByTheme(after).has(id)).toBe(false);
  });
});

describe("redo of a tier deletion", () => {
  it("after the tiers were renamed and reordered: same openings at the same place, undo keeps the edits", async () => {
    const a = await rankNext("S");
    const b = await rankNext("S");
    await deleteTier("S");
    const after = await db.placements.toArray();
    await undo();
    await renameTier("S", "Dieu");
    await moveTier("S", 4);
    const edited = await state();
    await redo();
    expect(await db.tiers.get("S")).toBeUndefined();
    expect(await db.placements.toArray()).toEqual(after);
    const rows = (await db.journal.toArray()).filter((r) => r.kind === "tier-delete").slice(-6);
    expect(rows.filter(isThemeRow).map((r) => r.themeId)).toEqual(expect.arrayContaining([a, b]));
    await undo();
    expect(await state()).toEqual(edited);
  });

  it("an empty tier, with the tier list full again meanwhile", async () => {
    for (let i = 0; i < 5; i++) await addTier(`T${i}`, "grey");
    await deleteTier("D");
    await undo();
    expect(await db.tiers.count()).toBe(10);
    await redo();
    expect(await db.tiers.count()).toBe(9);
    expect(await db.tiers.get("D")).toBeUndefined();
  });
});

describe("what changed under the stack", () => {
  it("an id that became an alias empties it, even when only the stack names it", async () => {
    await rankNext("S");
    const second = await rankNext("S");
    await undo();
    await undo();
    expect(await db.placements.count()).toBe(0);
    const renamed = ids(40).map((id) => (id === second ? "new-id" : id));
    setCatalog(loadCatalog(catalogOf(renamed, { [second]: "new-id" })));
    await ensureCurrent();
    expect(await redo()).toBeNull();
    expect(await db.placements.count()).toBe(0);
  });

  it("the next opening left the catalog: another one is drawn", async () => {
    await rankNext("S");
    const next = await current();
    await undo();
    setCatalog(loadCatalog(catalogOf(ids(40).filter((id) => id !== next))));
    await ensureCurrent();
    await redo();
    expect(await db.placements.count()).toBe(1);
    expect(ids(40)).toContain(await current());
    expect(await current()).not.toBe(next);
  });

  it("a tier list that no longer fits drops it and writes nothing", async () => {
    const id = await rankNext("S");
    await move(id, "A", 0);
    await undo();
    await db.placements.update(id, { tier: "C" });
    const before = await state();
    expect(await redo()).toBeNull();
    expect(await state()).toEqual(before);
    expect(await readRedo()).toEqual([]);
  });
});

describe("wipe and import", () => {
  it("both empty the stack, their « Annuler » brings it back", async () => {
    await rankNext("S");
    const after = await state();
    await undo();
    const stack = await readRedo();
    expect(stack).toHaveLength(1);

    const wiped = await wipeProgress();
    expect(await readRedo()).toEqual([]);
    await ensureCurrent();
    await rankNext("B");
    await undo();
    await restoreProgress(wiped, wiped.redo);
    expect(await readRedo()).toEqual(stack);

    const replaced = await replaceWithBackup(await exportBackup());
    expect(await readRedo()).toEqual([]);
    await restoreBackup(replaced, replaced.redo);
    await redo();
    expect(await state()).toEqual(after);
  });

  it("the exported file has no trace of it", async () => {
    await rankNext("S");
    await undo();
    const backup = await exportBackup();
    expect(backup).not.toHaveProperty("redo");
    expect(backup.queue).toEqual((await db.meta.get("queue"))?.value);
    expect(parseBackup(JSON.stringify(backup))).not.toBeNull();
  });
});

describe("redo of what came with the other features", () => {
  it("an opening chosen in the Liste: played again, and nothing goes to the journal", async () => {
    const first = await current();
    const chosen = ids(40).find((id) => id !== first) as string;
    const journal = await db.journal.count();
    await playNow(chosen);
    const after = await state();
    await undo();
    expect(await current()).toBe(first);
    expect((await redo())?.kind).toBe("play");
    expect(await state()).toEqual(after);
    expect(await db.journal.count()).toBe(journal);
  });

  it("a kept opening: the mark goes again, comes back with the undo", async () => {
    const id = await rankNext("A");
    await toggleFlag(id);
    await keep(id);
    expect(await db.flags.count()).toBe(0);
    await undo();
    expect(await db.flags.get(id)).toBeDefined();
    await redo();
    expect(await db.flags.count()).toBe(0);
    await undo();
    expect(await db.flags.get(id)).toBeDefined();
  });

  it("a marked opening moved, undone, then moved again: the mark goes both times", async () => {
    const id = await rankNext("A");
    await toggleFlag(id);
    await move(id, "S", 0, true);
    await undo();
    expect((await db.placements.get(id))?.tier).toBe("A");
    await redo();
    expect((await db.placements.get(id))?.tier).toBe("S");
    expect(await db.flags.count()).toBe(0);
  });
});
