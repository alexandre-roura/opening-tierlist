import { describe, expect, it } from "vitest";
import { advance } from "./spring";

const run = (dt: number, seconds: number) => {
  const s = { at: 0, speed: 0 };
  let peak = 0;
  let restAt = Number.POSITIVE_INFINITY;
  for (let t = dt; t <= seconds; t += dt) {
    const moving = advance(s, 1, dt);
    peak = Math.max(peak, s.at);
    if (!moving) restAt = Math.min(restAt, t);
  }
  return { ...s, peak, restAt };
};

describe("spring", () => {
  it("settles on its target quickly, a little past it on the way", () => {
    const s = run(1 / 60, 1.5);
    expect(s.at).toBe(1);
    expect(s.restAt).toBeLessThan(0.8);
    expect(s.peak).toBeGreaterThan(1.01);
    expect(s.peak).toBeLessThan(1.1);
  });

  it("moves the same at 60 and 120 Hz", () => {
    expect(run(1 / 60, 0.1).at).toBeCloseTo(run(1 / 120, 0.1).at, 2);
  });

  it("takes a new target on the way without a jump", () => {
    const s = { at: 0, speed: 0 };
    advance(s, 1, 0.08);
    const before = s.at;
    advance(s, 0.2, 1 / 240);
    expect(Math.abs(s.at - before)).toBeLessThan(0.05);
  });
});
