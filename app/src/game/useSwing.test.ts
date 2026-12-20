import { swing, tiltFor } from "./useSwing";

describe("swing", () => {
  it("leans into the move, up to a limit", () => {
    expect(tiltFor(0)).toBe(0);
    expect(tiltFor(1)).toBeGreaterThan(0);
    expect(tiltFor(-1)).toBe(-tiltFor(1));
    expect(tiltFor(50)).toBe(tiltFor(500));
  });

  it("let go, swings past straight then comes to rest", () => {
    let [angle, speed] = [12, 0];
    const seen: number[] = [];
    for (let i = 0; i < 240; i++) {
      [angle, speed] = swing(angle, speed, 0, 1 / 120);
      seen.push(angle);
    }
    expect(Math.min(...seen)).toBeLessThan(-1);
    expect(Math.max(...seen)).toBeLessThanOrEqual(12);
    expect(Math.abs(angle)).toBeLessThan(0.1);
  });
});
