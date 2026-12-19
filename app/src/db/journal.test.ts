import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadCatalog } from "../catalog/catalog";
import type { Catalog, Theme } from "../catalog/types";
import { isThemeRow, type JournalRow, latestByTheme } from "../domain/journal";
import { deleteTier, ensureCurrent, move, rank, setCatalog, skip, undo } from "./actions";
import {
  type Backup,
  exportBackup,
  parseBackup,
  replaceWithBackup,
  restoreBackup,
  restoreProgress,
  wipeProgress,
} from "./backup";
import { db } from "./db";
import { stamp } from "./journal";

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
const fixture = (aliases: Record<string, string> = {}): Catalog => ({
  schemaVersion: 1,
  generatedAt: "x",
  waves: [1],
  aliases,
  themes: Array.from({ length: 8 }, (_, i) => theme(`T0${i}-OP1`)),
});

const T0 = new Date(2026, 11, 12, 20).getTime();
let now = T0;

/** In the order they were written. */
const rows = async () => (await db.journal.toArray()).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
const brief = (r: JournalRow) =>
  isThemeRow(r)
    ? [r.kind, r.themeId, r.from?.tier ?? null, r.to?.tier ?? null]
    : [r.kind, `tier ${r.tier.id}`];

/** What the journal promises: its last standing row per opening is where the opening is. */
async function expectInLine() {
  const placements = new Map((await db.placements.toArray()).map((p) => [p.themeId, p]));
  for (const [id, { to }] of latestByTheme(await db.journal.toArray())) {
    const p = placements.get(id);
    expect([id, p?.tier, p?.order]).toEqual([id, to?.tier, to?.order]);
  }
}

async function rankNext(tier: string): Promise<string> {
  const id = (await ensureCurrent()) as string;
  now += 1000;
  await rank(id, tier);
  return id;
}
const copy = (b: Backup) => JSON.parse(JSON.stringify(b));

beforeEach(async () => {
  now = T0;
  vi.spyOn(Date, "now").mockImplementation(() => now);
  await db.delete();
  await db.open();
  setCatalog(loadCatalog(fixture()));
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("journal", () => {
  it("rank, move and skip each write a dated row; the rank dates the placement", async () => {
    const a = await rankNext("S");
    now += 1000;
    await move(a, "B", 0);
    const b = (await ensureCurrent()) as string;
    now += 1000;
    await skip(b);
    const all = await rows();
    expect(all.map(brief)).toEqual([
      ["rank", a, null, "S"],
      ["move", a, "S", "B"],
      ["skip", b, null, null],
    ]);
    expect(all.map((r) => r.at)).toEqual([T0 + 1000, T0 + 2000, T0 + 3000]);
    expect(new Set(all.map((r) => r.id)).size).toBe(3);
    expect((await db.placements.get(a))?.placedAt).toBe(T0 + 2000);
    await expectInLine();
  });

  it("reordering inside a tier keeps the date; an undated placement gets one only by changing tier", async () => {
    const a = await rankNext("S");
    await rankNext("S");
    now += 1000;
    await move(a, "S", 1);
    expect((await db.placements.get(a))?.placedAt).toBe(T0 + 1000);

    const snapshot = { song: "s", anime: "a", thumb: "t" };
    await db.placements.put({ themeId: "old", tier: "C", order: "a0", snapshot });
    await move("old", "C", 0);
    expect(await db.placements.get("old")).not.toHaveProperty("placedAt");
    now += 1000;
    await move("old", "D", 0);
    expect((await db.placements.get("old"))?.placedAt).toBe(now);
  });

  it("undo appends a row that names the action it cancels, and nothing is ever removed", async () => {
    const a = await rankNext("S");
    now += 1000;
    await move(a, "B", 0);
    await undo();
    const [ranked, moved, undone] = await rows();
    expect(undone && brief(undone)).toEqual(["undo", a, "B", "S"]);
    expect(undone?.undoes).toBe(moved?.action);
    expect((await db.placements.get(a))?.placedAt).toBe(T0 + 1000);
    expect(latestByTheme(await rows()).get(a)?.id).toBe(ranked?.id);
    await undo();
    expect(await db.journal.count()).toBe(4);
    expect(latestByTheme(await rows()).size).toBe(0);
  });

  it("deleting a tier: one row for the tier, one per opening, undone together", async () => {
    const a = await rankNext("A");
    const b = await rankNext("A");
    await rankNext("B");
    now += 1000;
    await deleteTier("A");
    const deletion = (await rows()).slice(3);
    expect(deletion.map(brief)).toEqual([
      ["tier-delete", "tier A"],
      ["tier-delete", a, "A", "B"],
      ["tier-delete", b, "A", "B"],
    ]);
    expect(deletion[0]).toMatchObject({ into: "B" });
    expect(new Set(deletion.map((r) => r.action)).size).toBe(1);
    // nobody ranked it again: its date stays
    expect((await db.placements.get(a))?.placedAt).toBe(T0 + 1000);
    await expectInLine();

    await undo();
    const back = (await rows()).slice(6);
    expect(back.map(brief)).toEqual([
      ["undo", "tier A"],
      ["undo", a, "B", "A"],
      ["undo", b, "B", "A"],
    ]);
    expect(back.every((r) => r.undoes === deletion[0]?.action)).toBe(true);
    await expectInLine();
  });

  it("the undo of an action made before the journal is a row of its own", async () => {
    const a = await rankNext("S");
    await db.journal.clear();
    await db.history.toCollection().modify((h) => {
      delete h.action;
    });
    await undo();
    const [r] = await rows();
    expect(r && brief(r)).toEqual(["undo", a, "S", null]);
    expect(r).not.toHaveProperty("undoes");
  });

  it("a refused action writes nothing", async () => {
    const a = (await ensureCurrent()) as string;
    await expect(rank(a, "nope")).rejects.toThrow();
    await expect(skip("ghost")).rejects.toThrow();
    expect(await move("ghost", "S", 0)).toBe(false);
    await undo();
    expect(await db.journal.count()).toBe(0);
  });

  it("is not trimmed like the undo history", async () => {
    const a = await rankNext("S");
    for (let i = 0; i < 40; i++) await move(a, i % 2 ? "A" : "B", 0);
    expect(await db.journal.count()).toBe(41);
    await expectInLine();
  });

  it("dates never go back for a small clock change, and follow the clock for a big one", async () => {
    await rankNext("S");
    now -= 5000;
    expect((await stamp()).at).toBe(T0 + 1001);
    now -= 3_600_000;
    expect((await stamp()).at).toBe(now);
  });
});

describe("aliases", () => {
  it("rows follow their opening and keep their id", async () => {
    const a = await rankNext("S");
    const [before] = await rows();
    setCatalog(loadCatalog(fixture({ [a]: "NEW-OP1" })));
    await ensureCurrent();
    expect(await rows()).toEqual([{ ...before, themeId: "NEW-OP1" }]);
    await expectInLine();
  });

  it("two openings merged into one: the journal ends where the kept placement is", async () => {
    const a = await rankNext("S");
    const b = await rankNext("C");
    setCatalog(loadCatalog(fixture({ [b]: a })));
    await ensureCurrent();
    expect((await db.placements.get(a))?.tier).toBe("S");
    expect((await rows()).map(brief).at(-1)).toEqual(["align", a, "C", "S"]);
    await expectInLine();
    await ensureCurrent();
    expect(await db.journal.count()).toBe(3);
  });
});

describe("backup", () => {
  it("round trip through a file", async () => {
    const a = await rankNext("A");
    await deleteTier("A");
    await undo();
    await move(a, "S", 0);
    const before = { journal: await rows(), placements: await db.placements.toArray() };
    const parsed = parseBackup(JSON.stringify(await exportBackup())) as Backup;
    await db.delete();
    await db.open();
    await restoreBackup(parsed);
    expect({ journal: await rows(), placements: await db.placements.toArray() }).toEqual(before);
    // the history that came along still cancels the right action
    await undo();
    await expectInLine();
  });

  it("refuses a malformed journal or date", async () => {
    await rankNext("A");
    await deleteTier("A");
    const ok = copy(await exportBackup());
    const [first] = ok.journal.filter(isThemeRow);
    const tierRow = ok.journal.find((r: JournalRow) => !isThemeRow(r));
    const read = (r: unknown) => parseBackup(JSON.stringify({ ...ok, journal: [r] }));
    expect(read(first)).not.toBeNull();
    expect(read(tierRow)).not.toBeNull();
    for (const patch of [
      { id: 1 },
      { action: undefined },
      { at: "hier" },
      { at: 1e300 },
      { kind: "autre" },
      { themeId: 3 },
      { from: undefined },
      { to: { tier: "S" } },
      { undoes: 4 },
    ])
      expect(read({ ...first, ...patch })).toBeNull();
    expect(read({ ...tierRow, tier: undefined })).toBeNull();
    expect(read({ ...tierRow, kind: "rank" })).toBeNull();
    expect(read({ ...tierRow, into: 1 })).toBeNull();
    expect(parseBackup(JSON.stringify({ ...ok, journal: {} }))).toBeNull();
    for (const placedAt of ["hier", -1, 1e300]) {
      const placements = ok.placements.map((p: object) => ({ ...p, placedAt }));
      expect(parseBackup(JSON.stringify({ ...ok, placements }))).toBeNull();
    }
  });

  it("one made before the journal keeps the rows and brings them in line", async () => {
    const a = await rankNext("S");
    const old = copy(await exportBackup());
    delete old.journal;
    for (const p of old.placements) delete p.placedAt;
    const b = await rankNext("B");
    now += 1000;
    await move(a, "D", 0);
    const before = await rows();

    const parsed = parseBackup(JSON.stringify(old)) as Backup;
    const snapshot = await replaceWithBackup(parsed);
    const after = await rows();
    expect(after.slice(0, 3)).toEqual(before);
    expect(
      after
        .slice(3)
        .map(brief)
        .sort((x, y) => Number(x[1] === b) - Number(y[1] === b)),
    ).toEqual([
      ["align", a, "D", "S"],
      ["align", b, "B", null],
    ]);
    expect(await db.placements.get(a)).not.toHaveProperty("placedAt");
    await expectInLine();

    // « Annuler » of the import
    await restoreBackup(snapshot);
    expect(await rows()).toEqual(before);
    await expectInLine();
  });

  it("an import brings its own journal; « Annuler » brings back the other one", async () => {
    await rankNext("S");
    const other = copy(await exportBackup());
    await rankNext("A");
    const before = await rows();
    const snapshot = await replaceWithBackup(other);
    expect(await rows()).toEqual(other.journal);
    await restoreBackup(snapshot);
    expect(await rows()).toEqual(before);
  });

  it("« Tout effacer » empties it, « Annuler » puts it back without what was done meanwhile", async () => {
    await rankNext("S");
    await rankNext("A");
    const before = await rows();
    const snapshot = await wipeProgress();
    expect(await db.journal.count()).toBe(0);
    await rankNext("D");
    expect(await db.journal.count()).toBe(1);
    await restoreProgress(snapshot);
    expect(await rows()).toEqual(before);
    await expectInLine();
  });
});
