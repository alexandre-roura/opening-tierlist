import Dexie from "dexie";
import { describe, expect, it } from "vitest";
import { TierDB } from "./db";

const V1 = {
  placements: "themeId, tier",
  history: "++id",
  skipped: "themeId",
  meta: "key",
  settings: "key",
  highlightOverrides: "themeId",
};

let n = 0;
const fresh = () => `tierdb-test-${++n}-${Math.random()}`;

describe("TierDB", () => {
  it("migration v1 → v2: placements survive and S, A, B, C, D are seeded", async () => {
    const name = fresh();
    const v1 = new Dexie(name);
    v1.version(1).stores(V1);
    await v1.open();
    const snapshot = { song: "s", anime: "a", thumb: "t" };
    await v1.table("placements").put({ themeId: "x", tier: "A", order: "a0", snapshot });
    v1.close();

    const db = new TierDB(name);
    await db.open();
    expect(db.verno).toBe(6);
    expect(await db.placements.get("x")).toEqual({ themeId: "x", tier: "A", order: "a0", snapshot });
    const tiers = (await db.tiers.toArray()).sort((a, b) => (a.order < b.order ? -1 : 1));
    expect(tiers.map((t) => [t.id, t.label, t.color])).toEqual([
      ["S", "S", "red"],
      ["A", "A", "orange"],
      ["B", "B", "yellow"],
      ["C", "C", "green"],
      ["D", "D", "blue"],
    ]);
    // v1 indexes are unchanged
    expect((await db.placements.where("tier").equals("A").toArray()).map((p) => p.themeId)).toEqual(["x"]);
    db.close();
  });

  it("migration v2 → v3: every row survives and the ratings table starts empty", async () => {
    const name = fresh();
    const v2 = new Dexie(name);
    v2.version(1).stores(V1);
    v2.version(2).stores({ ...V1, tiers: "id" });
    await v2.open();
    const snapshot = { song: "s", anime: "a", thumb: "t" };
    const tier = { id: "t9", label: "Top", color: "violet", order: "a0" };
    await v2.table("tiers").put(tier);
    await v2.table("placements").put({ themeId: "x", tier: "t9", order: "a0", snapshot });
    await v2.table("settings").put({ key: "clipLen", value: 20 });
    await v2
      .table("meta")
      .put({ key: "queue", value: { seed: 1, draws: 2, current: "y", lastFranchise: null } });
    v2.close();

    const db = new TierDB(name);
    await db.open();
    expect(db.verno).toBe(6);
    // no reseeding: the user's tiers stay as they were
    expect(await db.tiers.toArray()).toEqual([tier]);
    expect(await db.placements.get("x")).toEqual({ themeId: "x", tier: "t9", order: "a0", snapshot });
    expect(await db.settings.get("clipLen")).toEqual({ key: "clipLen", value: 20 });
    expect((await db.meta.get("queue"))?.value.current).toBe("y");
    expect(await db.ratings.count()).toBe(0);
    await db.ratings.put({ themeId: "x", scores: { 1: 4, 3: 2 } });
    expect(await db.ratings.get("x")).toEqual({ themeId: "x", scores: { 1: 4, 3: 2 } });
    db.close();
  });

  it("migration v3 → v6: every row survives, undated, the journal, the flags and the reports start empty", async () => {
    const name = fresh();
    const v3 = new Dexie(name);
    v3.version(3).stores({ ...V1, tiers: "id", ratings: "themeId" });
    await v3.open();
    const placement = {
      themeId: "x",
      tier: "S",
      order: "a0",
      snapshot: { song: "s", anime: "a", thumb: "t" },
    };
    await v3.table("placements").put(placement);
    await v3.table("ratings").put({ themeId: "x", scores: { 1: 4 } });
    v3.close();

    const db = new TierDB(name);
    await db.open();
    expect(db.verno).toBe(6);
    expect(await db.placements.toArray()).toEqual([placement]);
    expect(await db.ratings.get("x")).toEqual({ themeId: "x", scores: { 1: 4 } });
    expect(await db.journal.count()).toBe(0);
    expect(await db.flags.count()).toBe(0);
    expect(await db.reports.count()).toBe(0);
    db.close();
  });

  it("a fresh install gets the five default tiers", async () => {
    const db = new TierDB(fresh());
    await db.open();
    expect((await db.tiers.toArray()).map((t) => t.id).sort()).toEqual(["A", "B", "C", "D", "S"]);
    db.close();
  });

  it("delete then open (dev reset) seeds the default tiers again", async () => {
    const db = new TierDB(fresh());
    await db.open();
    await db.tiers.clear();
    await db.delete();
    await db.open();
    expect(await db.tiers.count()).toBe(5);
    db.close();
  });
});
