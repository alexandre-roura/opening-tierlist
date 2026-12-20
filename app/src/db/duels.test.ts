import { beforeEach, describe, expect, it } from "vitest";
import { loadCatalog } from "../catalog/catalog";
import type { Catalog, Theme } from "../catalog/types";
import { choose, type DuelState, duelOf, orderOf } from "../domain/duel";
import { standingRows } from "../domain/journal";
import { byOrder } from "../domain/order";
import { deleteTier, ensureCurrent, move, redo, setCatalog, undo } from "./actions";
import { exportBackup, parseBackup, restoreBackup, restoreProgress, wipeProgress } from "./backup";
import { db } from "./db";
import { readDuel } from "./duelRows";
import { applyDuel, type DuelSession, openDuel, saveDuel } from "./duels";
import { mergeWithBackup } from "./merge";

function theme(id: string): Theme {
  return {
    id,
    kind: "OP",
    anime: { title: `Anime ${id}`, anilistId: 1, franchise: id, cover: "c" },
    song: { title: `Song ${id}`, artists: [] },
    sequence: 1,
    year: 2000,
    video: { url: "v" },
    highlight: { start: 0, source: "default" },
    thumb: `t-${id}`,
    popularity: { anilist: 1, score: 1 },
    wave: 1,
  };
}
const fixture = (aliases: Record<string, string> = {}): Catalog => ({
  schemaVersion: 1,
  generatedAt: "x",
  waves: [1],
  aliases,
  themes: ["a", "b", "c", "d", "e", "z"].map(theme),
});

const place = (id: string, tier: string, order: string) =>
  db.placements.put({ themeId: id, tier, order, snapshot: { song: id, anime: id, thumb: id } });

const tierIds = async (tier = "S") =>
  (await db.placements.where("tier").equals(tier).toArray()).sort(byOrder).map((p) => p.themeId);

async function opened(tier = "S"): Promise<{ state: DuelState; session: DuelSession }> {
  const o = await openDuel(tier);
  if (!o) throw new Error("no duel");
  return o;
}

/** Plays up to `max` duels for someone who prefers the last letters, storing each choice. */
async function play(state: DuelState, max = Number.POSITIVE_INFINITY): Promise<DuelState> {
  let s = state;
  for (let n = 0; n < max; n++) {
    const d = duelOf(s);
    if (!d) break;
    s = choose(s, [d.left, d.right].sort()[1] as string);
    await saveDuel("S", s);
  }
  return s;
}

beforeEach(async () => {
  await db.delete();
  await db.open();
  setCatalog(loadCatalog(fixture()));
  for (const [i, id] of ["a", "b", "c", "d"].entries()) await place(id, "S", `a${i}`);
  await ensureCurrent();
});

describe("openDuel", () => {
  it("needs two openings, and writes nothing", async () => {
    await place("e", "A", "a0");
    expect(await openDuel("A")).toBeNull();
    expect(await openDuel("gone")).toBeNull();
    await opened();
    expect(await readDuel("S")).toBeNull();
  });

  it("picks the duels up where they were left", async () => {
    const s = await play((await opened()).state, 2);
    expect((await opened()).state).toEqual(s);
  });

  it("follows the tier (added, removed) and the catalogue's aliases", async () => {
    const { state, session } = await opened();
    await play(state);
    await applyDuel("S", session);
    expect(await tierIds()).toEqual(["d", "c", "b", "a"]);
    await place("e", "S", "a9");
    await db.placements.delete("c");
    expect(duelOf((await opened()).state)).not.toBeNull();
    expect((await opened()).state.sorted).toEqual(["d", "b", "a"]);

    setCatalog(loadCatalog({ ...fixture({ a: "z" }), themes: ["b", "c", "d", "e", "z"].map(theme) }));
    await ensureCurrent();
    expect((await opened()).state.sorted).toEqual(["d", "b", "z"]);
  });
});

describe("applyDuel", () => {
  it("writes the order with the tier's own keys, once undoable with the duels' state", async () => {
    const { state, session } = await opened();
    await play(state, 1);
    expect(await applyDuel("S", session)).toBe(true);
    expect(await tierIds()).toEqual(["b", "a", "c", "d"]);
    await play(await opened().then((o) => o.state));
    expect(await applyDuel("S", session)).toBe(true);
    expect(await tierIds()).toEqual(["d", "c", "b", "a"]);
    const orders = (await db.placements.where("tier").equals("S").toArray()).map((p) => p.order);
    expect(orders.sort()).toEqual(["a0", "a1", "a2", "a3"]);

    // Two writes, one entry: one « Annuler ».
    expect(await db.history.count()).toBe(1);
    expect((await undo())?.kind).toBe("duel");
    expect(await tierIds()).toEqual(["a", "b", "c", "d"]);
    expect(await readDuel("S")).toBeNull();
  });

  it("does nothing without a choice, nor when the order is already the right one", async () => {
    const { session } = await opened();
    expect(await applyDuel("S", session)).toBe(false);
    for (const [i, id] of ["d", "c", "b", "a"].entries()) await place(id, "S", `a${i}`);
    const again = await opened();
    await play(again.state);
    expect(await applyDuel("S", again.session)).toBe(false);
    expect(await db.history.count()).toBe(0);
    expect((await opened()).state.current).toBeNull();
  });

  it("survives the tier deleted, or an opening moved away meanwhile", async () => {
    const { state, session } = await opened();
    await play(state, 3);
    await move("b", "A", 0);
    await applyDuel("S", session);
    expect((await tierIds()).sort()).toEqual(["a", "c", "d"]);
    await deleteTier("S");
    expect(await applyDuel("S", session)).toBe(true);
    expect((await tierIds("A")).sort()).toEqual(["a", "b", "c", "d"]);
  });

  it("gives new keys when two were equal", async () => {
    await place("b", "S", "a0");
    const { state, session } = await opened();
    await play(state);
    await applyDuel("S", session);
    expect(await tierIds()).toEqual(["d", "c", "b", "a"]);
  });
});

describe("backup", () => {
  it("carries the duels and their undo entry", async () => {
    const { state, session } = await opened();
    await play(state, 2);
    await applyDuel("S", session);
    const backup = parseBackup(JSON.stringify(await exportBackup()));
    expect(backup?.duels).toHaveLength(1);
    const before = await readDuel("S");
    await wipeProgress();
    expect(await readDuel("S")).toBeNull();
    if (!backup) throw new Error("refused");
    await restoreBackup(backup);
    expect(await readDuel("S")).toEqual(before);
    await undo();
    expect(await tierIds()).toEqual(["a", "b", "c", "d"]);
  });

  it("puts them back with the « Annuler » of a wipe", async () => {
    const s = await play((await opened()).state, 2);
    const before = await wipeProgress();
    await restoreProgress(before);
    expect(await readDuel("S")).toEqual(s);
  });

  it("an older backup has none: those here stay; a broken one is refused", async () => {
    const s = await play((await opened()).state, 2);
    const { duels: _, ...old } = await exportBackup();
    const parsed = parseBackup(JSON.stringify(old));
    if (!parsed) throw new Error("refused");
    await restoreBackup(parsed);
    expect(await readDuel("S")).toEqual(s);
    expect(orderOf((await opened()).state)).toEqual(orderOf(s));
    expect(parseBackup(JSON.stringify({ ...old, duels: [{ key: "duel:S", value: {} }] }))).toBeNull();
    expect(parseBackup(JSON.stringify({ ...old, duels: [{ key: "queue", value: s }] }))).toBeNull();
    const entry = { kind: "duel", at: 1, tier: "S", before: [], duelBefore: {} };
    expect(parseBackup(JSON.stringify({ ...old, history: [entry] }))).toBeNull();
    expect(parseBackup(JSON.stringify({ ...old, history: [{ ...entry, duelBefore: null }] }))).not.toBeNull();
  });
});

describe("duels with the journal, « Rétablir » and the merge", () => {
  const spots = async (undone: boolean) =>
    (await db.journal.toArray()).filter((r) => (r.kind === "undo") === undone && "themeId" in r);

  it("a visit that writes twice is one gesture in the journal; its undo takes all of it back", async () => {
    const { state, session } = await opened();
    await play(state, 2);
    await applyDuel("S", session);
    await play((await readDuel("S")) as DuelState);
    await applyDuel("S", session);
    const rows = await spots(false);
    expect(rows.length).toBeGreaterThan(0);
    expect(new Set(rows.map((r) => r.action)).size).toBe(1);
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
    expect(standingRows(await db.journal.toArray()).filter((r) => r.kind === "move")).toHaveLength(
      rows.length,
    );
    await undo();
    expect(standingRows(await db.journal.toArray()).filter((r) => r.kind === "move")).toEqual([]);
  });

  it("keeps the dates of the openings", async () => {
    await db.placements.toCollection().modify({ placedAt: 42 });
    const { state, session } = await opened();
    await play(state);
    await applyDuel("S", session);
    expect((await db.placements.toArray()).every((p) => p.placedAt === 42)).toBe(true);
  });

  it("undone then redone: the order and the state of the duels come back", async () => {
    const before = await tierIds();
    const { state, session } = await opened();
    await play(state);
    await applyDuel("S", session);
    const after = await tierIds();
    const duel = await readDuel("S");
    expect(after).not.toEqual(before);
    await undo();
    expect(await tierIds()).toEqual(before);
    expect((await redo())?.kind).toBe("duel");
    expect(await tierIds()).toEqual(after);
    expect(await readDuel("S")).toEqual(duel);
    await undo();
    expect(await tierIds()).toEqual(before);
  });

  it("is not redone once the tier has changed", async () => {
    const { state, session } = await opened();
    await play(state);
    await applyDuel("S", session);
    await undo();
    const first = (await tierIds())[0] as string;
    await db.placements.update(first, { tier: "A" });
    expect(await redo()).toBeNull();
  });

  it("the order it gave reaches the other device", async () => {
    const other = await exportBackup();
    const { state, session } = await opened();
    await play(state);
    await applyDuel("S", session);
    const after = await tierIds();
    const mine = await exportBackup();
    await restoreBackup(other);
    await mergeWithBackup(mine);
    expect(await tierIds()).toEqual(after);
    expect(await readDuel("S")).toEqual(mine.duels?.[0]?.value);
  });
});
