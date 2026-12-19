import { describe, expect, it } from "vitest";
import { AXES, axisPoint, CENTER, RADIUS, ringPath, scoresPath } from "./geometry";

describe("radar", () => {
  it("the first axis points up, the others follow clockwise", () => {
    expect(axisPoint(1, 1)).toEqual({ x: CENTER.x, y: CENTER.y - RADIUS });
    expect(axisPoint(2, 1).x).toBeGreaterThan(CENTER.x);
    expect(axisPoint(5, 1).x).toBeLessThan(CENTER.x);
    for (const n of AXES) expect(axisPoint(n, 0)).toEqual(CENTER);
  });

  it("five top scores fill the outer ring, five 3 the 60 % one", () => {
    expect(scoresPath({ 1: 5, 2: 5, 3: 5, 4: 5, 5: 5 })).toBe(ringPath(1));
    expect(scoresPath({ 1: 3, 2: 3, 3: 3, 4: 3, 5: 3 })).toBe(ringPath(0.6));
  });

  it("a missing score stays at the centre; nothing rated draws nothing", () => {
    expect(scoresPath({ 1: 5 })).toBe(
      `M150 ${CENTER.y - RADIUS} ${Array(4).fill(`L${CENTER.x} ${CENTER.y}`).join(" ")} Z`,
    );
    expect(scoresPath({})).toBeNull();
    expect(scoresPath({ 1: undefined })).toBeNull();
  });
});
