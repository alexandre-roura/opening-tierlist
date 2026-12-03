import { beforeEach, describe, expect, it } from "vitest";
import { loadCatalog } from "../catalog/catalog";
import type { Catalog, Theme } from "../catalog/types";
import { ensureCurrent, renameTier, setCatalog } from "../db/actions";
import { db } from "../db/db";
import { useUi } from "../state/ui";
import { moveTile, rankCurrent, removeTier, skipCurrent, undoLast } from "./commands";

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

  it("a double « 3 » on the same theme ranks once", async () => {
    const cur = (await ensureCurrent()) as string;
    const results = await Promise.all([rankCurrent("B", undefined, cur), rankCurrent("B", undefined, cur)]);
    expect(results).toEqual([true, false]);
    const ps = await db.placements.toArray();
    expect(ps.map((p) => p.themeId)).toEqual([cur]);
    expect(toast()?.text).toBe(`« Song ${cur} » en B`);
  });

  it("rankCurrent / skipCurrent with a stale expectedId do nothing and show no toast", async () => {
    await ensureCurrent();
    expect(await rankCurrent("S", undefined, "not-current")).toBe(false);
    expect(await skipCurrent("not-current")).toBe(false);
    expect(await db.placements.count()).toBe(0);
    expect(await db.skipped.count()).toBe(0);
    expect(toast()).toBeNull();
  });

  it("toasts use the tier label, not its id", async () => {
    const cur = (await ensureCurrent()) as string;
    await renameTier("S", "Dieu");
    await renameTier("C", "Bof");
    await rankCurrent("S");
    expect(toast()?.text).toBe(`« Song ${cur} » en Dieu`);
    await moveTile(cur, "C", 0);
    expect(toast()?.text).toBe(`« Song ${cur} » déplacé en Bof`);
  });

  it("removeTier deletes the tier with an undoable toast; undo brings it back", async () => {
    await ensureCurrent();
    await renameTier("B", "Moyen");
    await removeTier("B");
    expect(await db.tiers.get("B")).toBeUndefined();
    expect(toast()?.text).toBe("Tier « Moyen » supprimé");
    expect(toast()?.undoable).toBe(true);
    await undoLast();
    expect((await db.tiers.get("B"))?.label).toBe("Moyen");
  });
});
