import { beforeEach, describe, expect, it } from "vitest";
import { db } from "../db/db";
import { useUi } from "../state/ui";
import { resetLocalData } from "./resetLocalData";

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe("resetLocalData", () => {
  it("clears placements, history, skipped and queue", async () => {
    await db.placements.put({
      themeId: "a",
      tier: "A",
      order: "a1",
      snapshot: { song: "s", anime: "n", thumb: "" },
    });
    await db.skipped.put({ themeId: "b" } as never);
    await db.history.add({ at: 1, kind: "rank", themeId: "a", before: null, after: null } as never);
    await db.meta.put({ key: "queue", value: { cursor: 3 } as never });
    useUi.setState({ mode: "full", playing: true });

    await resetLocalData();

    expect(await db.placements.count()).toBe(0);
    expect(await db.history.count()).toBe(0);
    expect(await db.skipped.count()).toBe(0);
    expect(await db.meta.count()).toBe(0);
    expect(useUi.getState().mode).toBe("clip");
    expect(useUi.getState().playing).toBe(false);
  });
});

describe("resetLocalData and tiers", () => {
  it("leaves the five default tiers", async () => {
    await db.tiers.clear();
    await db.tiers.put({ id: "x", label: "X", color: "grey", order: "a0" });
    await resetLocalData();
    expect((await db.tiers.toArray()).map((t) => t.id).sort()).toEqual(["A", "B", "C", "D", "S"]);
  });
});
