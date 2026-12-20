import { beforeEach, describe, expect, it } from "vitest";
import { db, type Placement, type PlacementEntry } from "./db";
import { lastActivity } from "./evening";

const placed = (themeId: string, tier: string): Placement => ({
  themeId,
  tier,
  order: "a0",
  snapshot: { song: themeId, anime: themeId, thumb: "" },
});
const row = (id: string, at: number, kind: "skip" | "align") =>
  ({ id, action: id, at, kind, themeId: "x", from: null, to: null }) as const;
const queueBefore = { seed: 1, draws: 0, current: null, lastFranchise: null };

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe("lastActivity", () => {
  it("knows nothing on a first visit", async () => {
    expect(await lastActivity()).toEqual({ at: null, ranked: new Map() });
  });

  it("takes the last gesture of the journal, never an align row", async () => {
    await db.journal.bulkAdd([row("a", 10, "skip"), row("b", 20, "skip"), row("c", 30, "align")]);
    expect((await lastActivity()).at).toBe(20);
  });

  it("falls back on the undo history, older than the journal: ranks and tier changes only", async () => {
    const base = { queueBefore, skippedBefore: null };
    const entries: PlacementEntry[] = [
      { ...base, at: 1, kind: "rank", themeId: "a", before: null, after: placed("a", "S") },
      { ...base, at: 2, kind: "rank", themeId: "b", before: null, after: placed("b", "S") },
      { ...base, at: 3, kind: "move", themeId: "a", before: placed("a", "S"), after: placed("a", "B") },
      { ...base, at: 4, kind: "move", themeId: "b", before: placed("b", "S"), after: placed("b", "S") },
      { ...base, at: 5, kind: "skip", themeId: "c", before: null, after: null },
    ];
    await db.history.bulkAdd(entries);
    expect(await lastActivity()).toEqual({
      at: 5,
      ranked: new Map([
        ["a", 3],
        ["b", 2],
      ]),
    });
  });
});
