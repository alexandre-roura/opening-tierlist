import { beforeEach, describe, expect, it } from "vitest";
import { loadCatalog } from "../catalog/catalog";
import type { Catalog, Theme } from "../catalog/types";
import { ensureCurrent, setCatalog } from "../db/actions";
import { db } from "../db/db";
import { useUi } from "../state/ui";
import { moveTile, rankCurrent, skipCurrent, undoLast } from "./commands";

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
const fixture = (): Catalog => ({
  schemaVersion: 1,
  generatedAt: "x",
  waves: [1],
  aliases: {},
  themes: ["a", "b", "c", "d"].map(theme),
});

const toast = () => useUi.getState().toast;

beforeEach(async () => {
  await db.delete();
  await db.open();
  setCatalog(loadCatalog(fixture()));
  useUi.setState({ toast: null, freshId: null });
});

describe("commands", () => {
  it("rankCurrent ranks the queue's current theme, toasts and marks it fresh", async () => {
    const cur = (await ensureCurrent()) as string;
    await rankCurrent("S");
    expect((await db.placements.get(cur))?.tier).toBe("S");
    expect(toast()?.text).toBe(`« Song ${cur} » en S`);
    expect(toast()?.undoable).toBe(true);
    expect(useUi.getState().freshId).toBe(cur);
  });

  it("moveTile toasts « song » déplacé en tier", async () => {
    const cur = (await ensureCurrent()) as string;
    await rankCurrent("S");
    await moveTile(cur, "C", 0);
    expect((await db.placements.get(cur))?.tier).toBe("C");
    expect(toast()?.text).toBe(`« Song ${cur} » déplacé en C`);
  });

  it("skipCurrent toasts « song » passé", async () => {
    const cur = (await ensureCurrent()) as string;
    await skipCurrent();
    expect(toast()?.text).toBe(`« Song ${cur} » passé`);
  });

  it("undoLast toasts Annulé without undo button; nothing when history is empty", async () => {
    await ensureCurrent();
    await undoLast();
    expect(toast()).toBeNull();
    await rankCurrent("A");
    await undoLast();
    expect(toast()?.text).toBe("Annulé");
    expect(toast()?.undoable).toBe(false);
    expect(await db.placements.count()).toBe(0);
  });

  it("concurrent rankCurrent calls rank two different themes", async () => {
    await ensureCurrent();
    await Promise.all([rankCurrent("S"), rankCurrent("A")]);
    const ps = await db.placements.toArray();
    expect(ps).toHaveLength(2);
    expect(new Set(ps.map((p) => p.tier))).toEqual(new Set(["S", "A"]));
  });
});
