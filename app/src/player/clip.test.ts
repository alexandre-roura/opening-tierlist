import { clipRange, fromFrac, resumeAt, shouldLoop, toFrac } from "./clip";

describe("clipRange", () => {
  it("clip window", () => {
    expect(clipRange("clip", 36, 25, 90)).toEqual([36, 61]);
  });
  it("clamps to duration", () => {
    expect(clipRange("clip", 80, 25, 90)).toEqual([65, 90]);
    expect(clipRange("clip", 10, 25, 20)).toEqual([0, 20]);
  });
  it("without known duration", () => {
    expect(clipRange("clip", 36, 25, undefined)).toEqual([36, 61]);
  });
  it("intro", () => {
    expect(clipRange("intro", 36, 25, 90)).toEqual([0, 10]);
    expect(clipRange("intro", 0, 25, 6)).toEqual([0, 6]);
    expect(clipRange("intro", 36, 25, undefined)).toEqual([0, 10]);
  });
  it("full", () => {
    expect(clipRange("full", 36, 25, 90)).toEqual([0, 90]);
    expect(clipRange("full", 36, 25, undefined)).toEqual([0, 0]);
  });
});

describe("shouldLoop", () => {
  it("loops when leaving the window by its end", () => {
    expect(shouldLoop(60, 61.3, [36, 61])).toBe(true);
  });
  it("does not loop when coming from elsewhere", () => {
    expect(shouldLoop(20, 61.3, [36, 61])).toBe(false);
  });
  it("does not loop on a deliberate seek", () => {
    expect(shouldLoop(55, 70, [36, 61])).toBe(false);
  });
});

describe("resumeAt", () => {
  it("returns the saved position when outside the range", () => {
    expect(resumeAt(65, 14, [0, 25])).toBe(14);
  });
  it("falls back to range start", () => {
    expect(resumeAt(65, undefined, [8, 33])).toBe(8);
  });
  it("keeps t when inside (inclusive)", () => {
    expect(resumeAt(15, 14, [0, 25])).toBe(15);
    expect(resumeAt(0, 14, [0, 25])).toBe(0);
    expect(resumeAt(25, 14, [0, 25])).toBe(25);
  });
});

describe("toFrac / fromFrac", () => {
  it("are reciprocal and clamped", () => {
    const r: [number, number] = [36, 61];
    expect(toFrac(48.5, r)).toBeCloseTo(0.5);
    expect(fromFrac(0.5, r)).toBeCloseTo(48.5);
    expect(fromFrac(toFrac(40, r), r)).toBeCloseTo(40);
    expect(toFrac(10, r)).toBe(0);
    expect(toFrac(99, r)).toBe(1);
    expect(fromFrac(-1, r)).toBe(36);
    expect(fromFrac(2, r)).toBe(61);
    expect(toFrac(5, [3, 3])).toBe(0);
  });
});
