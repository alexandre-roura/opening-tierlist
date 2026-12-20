import { beforeEach, describe, expect, it } from "vitest";
import { loadCatalog } from "../catalog/catalog";
import type { Catalog, Theme } from "../catalog/types";
import { ensureCurrent, renameTier, setCatalog } from "../db/actions";
import { exportBackup } from "../db/backup";
import { db } from "../db/db";
import { saveSetting } from "../settings/settings";
import { useUi } from "../state/ui";
import {
  importBackup,
  moveReplayed,
  moveTile,
  rankCurrent,
  redoLast,
  removeTier,
  skipCurrent,
  startNow,
  undoLast,
  wipeTierList,
} from "./commands";
import { LONG_TOAST_MS } from "./UndoToast";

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
  useUi.setState({ toast: null, freshId: null, replay: null });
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

  it("moveTile of a theme with no placement does nothing: false, no toast, not fresh", async () => {
    await ensureCurrent();
    expect(await moveTile("d", "C", 0)).toBe(false);
    expect(await db.placements.get("d")).toBeUndefined();
    expect(toast()).toBeNull();
    expect(useUi.getState().freshId).toBeNull();
  });

  it("skipCurrent toasts « song » passé", async () => {
    const cur = (await ensureCurrent()) as string;
    await skipCurrent();
    expect(toast()?.text).toBe(`« Song ${cur} » passé`);
  });

  it("startNow plays the opening, creating the queue if needed; its toast undoes it", async () => {
    expect(await db.meta.get("queue")).toBeUndefined();
    expect(await startNow("b")).toBe(true);
    // Drawn first or not, « b » is now the current one.
    expect((await db.meta.get("queue"))?.value.current).toBe("b");
    expect(await startNow("c")).toBe(true);
    expect(toast()).toMatchObject({ text: "« Song c » en cours", undoable: true });
    await undoLast();
    expect((await db.meta.get("queue"))?.value.current).toBe("b");
  });

  it("startNow of the current opening shows no toast; of a ranked one, does nothing", async () => {
    const cur = (await ensureCurrent()) as string;
    expect(await startNow(cur)).toBe(true);
    expect(toast()).toBeNull();
    await rankCurrent("S");
    useUi.setState({ toast: null });
    expect(await startNow(cur)).toBe(false);
    expect(toast()).toBeNull();
  });

  it("undoLast toasts Annulé with « Rétablir » alone; nothing when history is empty", async () => {
    await ensureCurrent();
    await undoLast();
    expect(toast()).toBeNull();
    await rankCurrent("A");
    await undoLast();
    expect(toast()?.text).toBe("Annulé");
    expect(toast()).toMatchObject({ undoable: false, redoable: true });
    expect(await db.placements.count()).toBe(0);
  });

  it("redoLast toasts Rétabli, undoable; nothing when there is nothing to redo", async () => {
    const id = (await ensureCurrent()) as string;
    await redoLast();
    expect(toast()).toBeNull();
    await rankCurrent("A");
    await undoLast();
    useUi.setState({ freshId: null });
    await redoLast();
    expect(toast()).toMatchObject({ text: "Rétabli", undoable: true });
    expect(toast()?.redoable).toBeUndefined();
    expect(useUi.getState().freshId).toBe(id);
    expect((await db.placements.get(id))?.tier).toBe("A");
    await undoLast();
    expect(await db.placements.count()).toBe(0);
  });

  it("wipe and import empty the redo stack, their Annuler brings it back", async () => {
    const id = (await ensureCurrent()) as string;
    const empty = await exportBackup();
    await rankCurrent("A");
    await undoLast();
    for (const heavy of [wipeTierList, () => importBackup(empty)]) {
      await heavy();
      const heavyToast = toast();
      await redoLast();
      expect(toast()).toBe(heavyToast);
      expect(await db.placements.count()).toBe(0);
      await toast()?.onUndo?.();
    }
    await redoLast();
    expect((await db.placements.get(id))?.tier).toBe("A");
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

  it("moveReplayed moves the replayed opening to the end of a tier; the current one is untouched", async () => {
    const first = (await ensureCurrent()) as string;
    await rankCurrent("S");
    const second = (await ensureCurrent()) as string;
    await rankCurrent("A");
    const cur = (await ensureCurrent()) as string;
    const resume = { mode: "clip" as const, time: 0, themeId: cur, positions: {}, playing: true };
    useUi.getState().startReplay(first, resume);
    expect(await moveReplayed("A", undefined, first)).toBe(true);
    const inA = (await db.placements.where("tier").equals("A").sortBy("order")).map((p) => p.themeId);
    expect(inA).toEqual([second, first]);
    expect(toast()?.text).toBe(`« Song ${first} » déplacé en A`);
    expect(await db.placements.get(cur)).toBeUndefined();
    expect((await db.meta.get("queue"))?.value.current).toBe(cur);
  });

  it("moveReplayed does nothing (no toast) without a replay, for another theme, or once unranked", async () => {
    const first = (await ensureCurrent()) as string;
    expect(await moveReplayed("A")).toBe(false);
    await rankCurrent("S");
    useUi.setState({ toast: null });
    const resume = { mode: "clip" as const, time: 0, themeId: null, positions: {}, playing: true };
    useUi.getState().startReplay(first, resume);
    expect(await moveReplayed("A", undefined, "other")).toBe(false);
    await db.placements.delete(first);
    expect(await moveReplayed("A", undefined, first)).toBe(false);
    expect(toast()).toBeNull();
  });

  it("moveReplayed to its own tier when already last is a no-op: no write, no undo entry, no toast", async () => {
    const first = (await ensureCurrent()) as string;
    await rankCurrent("S");
    const cur = (await ensureCurrent()) as string;
    useUi
      .getState()
      .startReplay(first, { mode: "clip", time: 0, themeId: cur, positions: {}, playing: true });
    useUi.setState({ toast: null });
    const history = await db.history.count();
    const before = await db.placements.get(first);
    expect(await moveReplayed("S", undefined, first)).toBe(false);
    expect(await db.placements.get(first)).toEqual(before);
    expect(await db.history.count()).toBe(history);
    expect(toast()).toBeNull();
  });
});

const resume = { mode: "clip" as const, time: 0, themeId: null, positions: {}, playing: true };
/** The game's replay and pending resume, as a visit to /partie leaves them. */
function staleGameUi() {
  useUi.setState({ replay: { themeId: "a", resume }, returning: resume });
}

describe("wipe and import", () => {
  it("wipeTierList empties the progress, keeps the tiers, toasts 8 s; Annuler restores", async () => {
    await ensureCurrent();
    await rankCurrent("S");
    await ensureCurrent();
    await rankCurrent("A");
    const tiers = await db.tiers.toArray();
    staleGameUi();
    await wipeTierList();
    expect(await db.placements.count()).toBe(0);
    expect(await db.tiers.toArray()).toEqual(tiers);
    expect(toast()?.text).toBe("Tier list effacée");
    expect(toast()?.undoable).toBe(true);
    expect(toast()?.ms).toBe(LONG_TOAST_MS);
    expect(useUi.getState().replay).toBeNull();
    expect(useUi.getState().returning).toBeNull();
    staleGameUi();
    await toast()?.onUndo?.();
    expect(await db.placements.count()).toBe(2);
    expect(useUi.getState().replay).toBeNull();
    expect(useUi.getState().returning).toBeNull();
  });

  it("importBackup replaces everything, toasts 8 s; Annuler brings the previous state back", async () => {
    const cur = (await ensureCurrent()) as string;
    await rankCurrent("A");
    const before = await exportBackup();
    const other = { ...before, placements: before.placements.map((p) => ({ ...p, tier: "S" })) };
    staleGameUi();
    await importBackup(other);
    expect((await db.placements.get(cur))?.tier).toBe("S");
    expect(toast()?.text).toBe("Sauvegarde importée");
    expect(toast()?.ms).toBe(LONG_TOAST_MS);
    expect(useUi.getState().replay).toBeNull();
    expect(useUi.getState().returning).toBeNull();
    await toast()?.onUndo?.();
    expect((await db.placements.get(cur))?.tier).toBe("A");
  });

  it("the wipe and its Annuler wait for a game command already queued", async () => {
    await ensureCurrent();
    const ranking = rankCurrent("S");
    const wiping = wipeTierList();
    await Promise.all([ranking, wiping]);
    expect(await db.placements.count()).toBe(0);
    expect(toast()?.text).toBe("Tier list effacée");
    const undo = toast()?.onUndo;
    await ensureCurrent();
    const again = rankCurrent("B");
    await Promise.all([again, undo?.()]);
    // The rank ran first, then the restore put back the state before the wipe: one placement, in S.
    const rows = await db.placements.toArray();
    expect(rows.map((p) => p.tier)).toEqual(["S"]);
  });

  it("wipe twice while the toast is live: Annuler restores the state before the first wipe", async () => {
    await ensureCurrent();
    await rankCurrent("S");
    await ensureCurrent();
    await rankCurrent("A");
    await wipeTierList();
    await wipeTierList();
    expect(toast()?.text).toBe("Tier list effacée");
    await toast()?.onUndo?.();
    expect(await db.placements.count()).toBe(2);
  });

  it("import twice while the toast is live: Annuler restores the state before the first import", async () => {
    const cur = (await ensureCurrent()) as string;
    await rankCurrent("A");
    const before = await exportBackup();
    const inS = { ...before, placements: before.placements.map((p) => ({ ...p, tier: "S" })) };
    const inB = { ...before, placements: before.placements.map((p) => ({ ...p, tier: "B" })) };
    await importBackup(inS);
    await importBackup(inB);
    expect((await db.placements.get(cur))?.tier).toBe("B");
    await toast()?.onUndo?.();
    expect((await db.placements.get(cur))?.tier).toBe("A");
  });

  it("a wipe after the first toast was replaced takes a fresh snapshot", async () => {
    await ensureCurrent();
    await rankCurrent("S");
    await wipeTierList();
    useUi.getState().showToast("autre");
    await ensureCurrent();
    await rankCurrent("B");
    await wipeTierList();
    await toast()?.onUndo?.();
    const rows = await db.placements.toArray();
    expect(rows.map((p) => p.tier)).toEqual(["B"]);
  });

  it("the wipe's Annuler restores only the progress: a setting changed meanwhile stays", async () => {
    await ensureCurrent();
    await rankCurrent("S");
    await ensureCurrent();
    await rankCurrent("A");
    await wipeTierList();
    await saveSetting("clipLen", 15);
    await renameTier("B", "Moyen");
    await toast()?.onUndo?.();
    expect(await db.placements.count()).toBe(2);
    expect((await db.settings.get("clipLen"))?.value).toBe(15);
    expect((await db.tiers.get("B"))?.label).toBe("Moyen");
  });

  it("the import waits for a game command already queued", async () => {
    await ensureCurrent();
    const empty = await exportBackup();
    const ranking = rankCurrent("S");
    const importing = importBackup(empty);
    await Promise.all([ranking, importing]);
    expect(await db.placements.count()).toBe(0);
    expect(toast()?.text).toBe("Sauvegarde importée");
  });
});
