import { describe, expect, it } from "vitest";
import { EVENING_GAP_MS, isNewEvening, mosaicColumns, recentlyRanked } from "./evening";

describe("isNewEvening", () => {
  it("starts once the pause is long enough", () => {
    expect(isNewEvening(EVENING_GAP_MS + 999, 1000)).toBe(false);
    expect(isNewEvening(EVENING_GAP_MS + 1000, 1000)).toBe(true);
  });

  it("is false without any activity, or with a date ahead of the clock", () => {
    expect(isNewEvening(EVENING_GAP_MS * 9, null)).toBe(false);
    expect(isNewEvening(0, EVENING_GAP_MS)).toBe(false);
  });
});

describe("recentlyRanked", () => {
  const at = (themeId: string, placedAt?: number) => ({ themeId, placedAt });
  const ids = (rows: { themeId: string }[]) => rows.map((r) => r.themeId);

  it("puts the latest first and stops at the limit", () => {
    expect(ids(recentlyRanked([at("a", 1), at("b", 3), at("c", 2)], new Map(), 2))).toEqual(["b", "c"]);
    expect(recentlyRanked(Array.from({ length: 30 }, (_, i) => at(`t${i}`, i)))).toHaveLength(10);
  });

  it("dates an older placement from the fallback, and leaves out the ones nobody can date", () => {
    const known = new Map([
      ["old", 5],
      ["b", 99],
    ]);
    expect(ids(recentlyRanked([at("a", 1), at("old"), at("b", 3), at("lost")], known))).toEqual([
      "old",
      "b",
      "a",
    ]);
  });
});

it("mosaicColumns never leaves a hole: one row up to five, then two full ones", () => {
  expect([1, 3, 5, 6, 7, 8, 9, 10].map(mosaicColumns)).toEqual([1, 3, 5, 3, 3, 4, 4, 5]);
});
