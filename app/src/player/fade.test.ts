import { FADE_MS, fadeMs, ramp } from "./fade";

describe("ramp", () => {
  it("goes linearly from one level to the other over the duration", () => {
    expect(ramp(1, 0, 0, 300)).toBe(1);
    expect(ramp(1, 0, 150, 300)).toBe(0.5);
    expect(ramp(0, 0.8, 75, 300)).toBeCloseTo(0.2);
    expect(ramp(1, 0, 300, 300)).toBe(0);
  });

  it("stays at the target past the end, and jumps there with no duration", () => {
    expect(ramp(1, 0, 900, 300)).toBe(0);
    expect(ramp(0.4, 1, 0, 0)).toBe(1);
    expect(ramp(0.4, 1, -5, 300)).toBe(0.4);
  });
});

describe("fadeMs", () => {
  it("is the fade length, or nothing when motion is reduced", () => {
    expect(fadeMs(false)).toBe(FADE_MS);
    expect(FADE_MS).toBeGreaterThanOrEqual(250);
    expect(FADE_MS).toBeLessThanOrEqual(400);
    expect(fadeMs(true)).toBe(0);
  });
});
