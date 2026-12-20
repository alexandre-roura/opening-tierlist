import { beforeEach, describe, expect, it } from "vitest";
import { loadCatalog } from "../catalog/catalog";
import type { Theme } from "../catalog/types";
import { ensureCurrent, setCatalog } from "../db/actions";
import { db } from "../db/db";
import { initialUiState, useUi } from "../state/ui";
import {
  keepReplayed,
  moveReplayed,
  moveTile,
  rankCurrent,
  skipCurrent,
  skipReviewed,
  toggleReview,
  undoLast,
} from "./commands";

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

const resume = { mode: "full" as const, time: 12, themeId: "z", positions: {}, playing: true };
const ui = () => useUi.getState();
const flags = async () => (await db.flags.toCollection().primaryKeys()).sort();
const inTier = async (tier: string) =>
  (await db.placements.where("tier").equals(tier).sortBy("order")).map((p) => p.themeId);

/** a, b, c ranked in B in that order, all marked; a review starts on `a`. */
beforeEach(async () => {
  await db.delete();
  await db.open();
  setCatalog(
    loadCatalog({
      schemaVersion: 1,
      generatedAt: "x",
      waves: [1],
      aliases: {},
      themes: ["a", "b", "c", "y", "z"].map(theme),
    }),
  );
  useUi.setState(initialUiState);
  for (const [i, themeId] of ["a", "b", "c"].entries()) {
    const snapshot = { song: themeId, anime: themeId, thumb: "t" };
    await db.placements.put({ themeId, tier: "B", order: `a${i}`, snapshot });
    await db.flags.put({ themeId, at: i });
  }
  await ensureCurrent();
});
const review = () => ui().startReplay("a", resume, ["b", "c"]);

describe("the mark", () => {
  it("stays on the current opening once ranked, and once passed", async () => {
    for (const act of [() => rankCurrent("S"), () => skipCurrent()]) {
      const cur = (await ensureCurrent()) as string;
      await toggleReview(cur);
      expect(ui().toast?.text).toBe(`« Song ${cur} » à revoir`);
      await act();
      expect(await flags()).toContain(cur);
    }
  });

  it("toggles off, without a say in the game's undo", async () => {
    await toggleReview("a");
    expect(await flags()).toEqual(["b", "c"]);
    expect(ui().toast).toMatchObject({ text: "« Song a » n'est plus à revoir", undoable: false });
    expect(await db.history.count()).toBe(0);
  });

  it("goes when its opening is moved from a replay, and comes back with the undo", async () => {
    ui().startReplay("a", resume);
    await moveReplayed("S", undefined, "a");
    expect(await flags()).toEqual(["b", "c"]);
    expect(ui().replay?.themeId).toBe("a");
    await undoLast();
    expect(await flags()).toEqual(["a", "b", "c"]);
    expect(await inTier("B")).toEqual(["a", "b", "c"]);
  });

  it("stays when put during this very replay, and when a tile is moved without a replay", async () => {
    ui().startReplay("a", resume);
    await toggleReview("a");
    await toggleReview("a");
    await moveReplayed("S", undefined, "a");
    await moveTile("b", "S", 0);
    expect(await flags()).toEqual(["a", "b", "c"]);
  });

  it("keeping an opening does not move it, wherever it sits in its tier", async () => {
    for (const id of ["a", "c"]) {
      ui().startReplay(id, resume);
      expect(await keepReplayed(id)).toBe(true);
      expect(ui().toast?.text).toBe(`« Song ${id} » gardé en B`);
    }
    expect(await inTier("B")).toEqual(["a", "b", "c"]);
    expect(await flags()).toEqual(["b"]);
    await undoLast();
    expect(await flags()).toEqual(["b", "c"]);
  });

  it("dropping the card back on its place keeps a marked opening, and does nothing otherwise", async () => {
    ui().startReplay("b", resume);
    expect(await moveReplayed("B", 1, "b")).toBe(true);
    expect(await flags()).toEqual(["a", "c"]);
    expect(await moveReplayed("B", 1, "b")).toBe(false);
    expect(await db.history.count()).toBe(1);
  });
});

describe("a review", () => {
  it("Passer keeps the mark; moving or keeping takes it off; the end goes back to the game", async () => {
    review();
    await skipReviewed("a");
    expect(ui().replay?.themeId).toBe("b");
    await moveReplayed("A", undefined, "b");
    expect(ui().replay?.themeId).toBe("c");
    expect(ui().review).toEqual([]);
    // Its own tier's key, already last there.
    await moveReplayed("B", undefined, "c");
    expect(ui()).toMatchObject({ replay: null, review: null, mode: "full", returning: resume });
    expect(await flags()).toEqual(["a"]);
    expect(await inTier("A")).toEqual(["b"]);
  });

  it("dragging the replayed tile decides too", async () => {
    review();
    await moveTile("a", "S", 0);
    expect(ui().replay?.themeId).toBe("b");
    expect(await flags()).toEqual(["b", "c"]);
  });

  it("a double press decides once", async () => {
    review();
    await Promise.all([moveReplayed("S", undefined, "a"), moveReplayed("S", undefined, "a")]);
    await Promise.all([skipReviewed("b"), skipReviewed("b")]);
    expect(ui().replay?.themeId).toBe("c");
    expect(await inTier("S")).toEqual(["a"]);
  });

  it("jumps over an opening unmarked or unranked meanwhile", async () => {
    review();
    await db.flags.delete("b");
    await db.placements.delete("c");
    await skipReviewed("a");
    expect(ui().replay).toBeNull();
  });

  it("an undo goes back to the opening undone, then on with the rest", async () => {
    review();
    await moveReplayed("S", undefined, "a");
    await undoLast();
    expect(ui().replay?.themeId).toBe("a");
    expect(ui().review).toEqual(["b", "c"]);
    expect(await flags()).toEqual(["a", "b", "c"]);
  });

  it("replaying another tile or going back leaves it", async () => {
    review();
    ui().startReplay("c", resume);
    expect(ui().review).toBeNull();
    review();
    ui().endReplay();
    expect(ui().review).toBeNull();
    await skipReviewed("a");
    expect(ui().replay).toBeNull();
  });
});
