import { describe, expect, it } from "vitest";
import {
  average,
  formatAverage,
  isComplete,
  isRevealed,
  isScores,
  SCORE_MAX,
  SCORE_MIN,
  suggestIndex,
  suggestTier,
  verdictPulse,
} from "./rating";
import type { TierDef } from "./tiers";

const tiers = (labels: string[]): TierDef[] =>
  labels.map((l, i) => ({ id: l, label: l, color: "red", order: `a${i}` }));

describe("average", () => {
  it("is null with no score", () => {
    expect(average({})).toBeNull();
  });

  it("averages the criteria rated so far", () => {
    expect(average({ 1: 5 })).toBe(5);
    expect(average({ 1: 4, 3: 2 })).toBe(3);
    expect(average({ 1: 5, 2: 4, 3: 4, 4: 3, 5: 3 })).toBeCloseTo(3.8);
  });

  it("ignores missing criteria", () => {
    expect(average({ 2: undefined, 4: 1 })).toBe(1);
  });
});

describe("suggestIndex", () => {
  it("spreads 1–5 linearly over the five default tiers, best first", () => {
    expect([5, 4, 3, 2, 1].map((a) => suggestIndex(a, 5))).toEqual([0, 1, 2, 3, 4]);
  });

  it("rounds to the nearest tier, a tie going to the better one", () => {
    expect(suggestIndex(4.6, 5)).toBe(0);
    expect(suggestIndex(4.5, 5)).toBe(0);
    expect(suggestIndex(4.4, 5)).toBe(1);
    expect(suggestIndex(3.8, 5)).toBe(1);
    expect(suggestIndex(1.4, 5)).toBe(4);
  });

  it("holds on averages of five scores (no float drift at the edges)", () => {
    // 17 / 5 = 3.4 → 1.6 tiers below S → B
    expect(suggestIndex(17 / 5, 5)).toBe(2);
    // 22 / 5 = 4.4 → 0.6 tiers below S → A
    expect(suggestIndex(22 / 5, 5)).toBe(1);
  });

  it("follows the number of tiers", () => {
    expect(suggestIndex(5, 3)).toBe(0);
    expect(suggestIndex(3, 3)).toBe(1);
    expect(suggestIndex(1, 3)).toBe(2);
    expect(suggestIndex(1, 10)).toBe(9);
    expect(suggestIndex(5, 10)).toBe(0);
    expect(suggestIndex(3, 10)).toBe(4); // 4.5 → the better one
    expect(suggestIndex(2.2, 2)).toBe(1);
    expect(suggestIndex(3, 2)).toBe(0);
  });

  it("one tier takes everything; none gives no index", () => {
    expect(suggestIndex(1, 1)).toBe(0);
    expect(suggestIndex(5, 1)).toBe(0);
    expect(suggestIndex(3, 0)).toBeNull();
  });

  it("clamps out-of-range averages", () => {
    expect(suggestIndex(9, 5)).toBe(0);
    expect(suggestIndex(-2, 5)).toBe(4);
  });
});

describe("suggestTier", () => {
  it("names the tier at the suggested position", () => {
    const t = tiers(["S", "A", "B", "C", "D"]);
    expect(suggestTier({ 1: 5, 2: 5, 3: 4, 4: 4, 5: 3 }, t)?.label).toBe("A");
    expect(suggestTier({ 1: 1 }, t)?.label).toBe("D");
  });

  it("is null without any score or without tiers", () => {
    expect(suggestTier({}, tiers(["S", "A"]))).toBeNull();
    expect(suggestTier({ 1: 3 }, [])).toBeNull();
  });
});

describe("formatAverage", () => {
  it("one decimal, French comma", () => {
    expect(formatAverage(3.8)).toBe("3,8");
    expect(formatAverage(4)).toBe("4,0");
    expect(formatAverage(11 / 3)).toBe("3,7");
  });
});

describe("isScores", () => {
  it("accepts criterion → score maps within the scale", () => {
    expect(SCORE_MIN).toBe(1);
    expect(SCORE_MAX).toBe(5);
    expect(isScores({})).toBe(true);
    expect(isScores({ 1: 1, 5: 5 })).toBe(true);
  });

  it("rejects other shapes", () => {
    expect(isScores(null)).toBe(false);
    expect(isScores([3])).toBe(false);
    expect(isScores({ 6: 3 })).toBe(false);
    expect(isScores({ 1: 0 })).toBe(false);
    expect(isScores({ 1: 2.5 })).toBe(false);
    expect(isScores({ 1: "3" })).toBe(false);
  });
});

describe("isComplete", () => {
  it("is true once all five criteria are rated", () => {
    expect(isComplete({})).toBe(false);
    expect(isComplete({ 1: 3, 2: 3, 3: 3, 4: 3 })).toBe(false);
    expect(isComplete({ 1: 3, 2: 3, 3: 3, 4: 3, 5: 1 })).toBe(true);
  });
});

describe("isRevealed", () => {
  it("hides the note until it is complete, or asked for with at least one score", () => {
    expect(isRevealed({}, false)).toBe(false);
    expect(isRevealed({ 1: 4, 2: 4, 3: 4, 4: 4 }, false)).toBe(false);
    expect(isRevealed({ 1: 4, 2: 4, 3: 4, 4: 4, 5: 4 }, false)).toBe(true);
    expect(isRevealed({ 1: 4 }, true)).toBe(true);
    expect(isRevealed({}, true)).toBe(false);
  });
});

describe("verdictPulse", () => {
  const v = (themeId: string, tier: string | null) => ({ themeId, tier });

  it("pulses the suggested tier when the note becomes complete", () => {
    expect(verdictPulse(v("a", null), v("a", "B"))).toBe("B");
  });

  it("pulses again when a complete note points to another tier", () => {
    expect(verdictPulse(v("a", "B"), v("a", "A"))).toBe("A");
  });

  it("does not pulse on an unchanged verdict, an incomplete note or another opening", () => {
    expect(verdictPulse(v("a", "B"), v("a", "B"))).toBeNull();
    expect(verdictPulse(v("a", "B"), v("a", null))).toBeNull();
    // an opening that arrives (or is replayed) already rated: no pulse
    expect(verdictPulse(v("a", null), v("b", "B"))).toBeNull();
    expect(verdictPulse(null, v("a", "B"))).toBeNull();
  });
});
