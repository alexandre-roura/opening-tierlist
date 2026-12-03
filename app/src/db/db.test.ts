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
    expect(db.verno).toBe(2);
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
