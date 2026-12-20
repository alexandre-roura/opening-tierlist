import { beforeEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { clearScores, setScore, unsetScore } from "./ratings";

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe("ratings", () => {
  it("setScore adds one criterion at a time, per opening", async () => {
    await setScore("a", 1, 4);
    await setScore("a", 3, 2);
    await setScore("b", 1, 5);
    expect(await db.ratings.get("a")).toEqual({ themeId: "a", scores: { 1: 4, 3: 2 } });
    expect(await db.ratings.get("b")).toEqual({ themeId: "b", scores: { 1: 5 } });
  });

  it("setScore replaces a criterion's score", async () => {
    await setScore("a", 2, 1);
    await setScore("a", 2, 5);
    expect((await db.ratings.get("a"))?.scores).toEqual({ 2: 5 });
  });

  it("unsetScore takes back one criterion; the last one takes the row with it", async () => {
    await setScore("a", 1, 4);
    await setScore("a", 2, 3);
    await unsetScore("a", 1);
    expect(await db.ratings.get("a")).toEqual({ themeId: "a", scores: { 2: 3 } });
    await unsetScore("a", 2);
    await unsetScore("b", 1);
    expect(await db.ratings.count()).toBe(0);
  });

  it("clearScores forgets the opening's scores only", async () => {
    await setScore("a", 1, 4);
    await setScore("b", 1, 2);
    await clearScores("a");
    expect(await db.ratings.get("a")).toBeUndefined();
    expect(await db.ratings.count()).toBe(1);
  });
});
