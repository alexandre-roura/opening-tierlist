import { describe, expect, it } from "vitest";
import { AXES, axisPoint, CENTER, RADIUS, ringPath, shapePath } from "./geometry";

describe("radar", () => {
  it("the first axis points up, the others follow clockwise", () => {
    expect(axisPoint(1, 1)).toEqual({ x: CENTER.x, y: CENTER.y - RADIUS });
    expect(axisPoint(2, 1).x).toBeGreaterThan(CENTER.x);
    expect(axisPoint(5, 1).x).toBeLessThan(CENTER.x);
    for (const n of AXES) expect(axisPoint(n, 0)).toEqual(CENTER);
  });

  it("equal corners make the rings; a corner at 0 stays at the centre", () => {
    expect(shapePath([1, 1, 1, 1, 1])).toBe(ringPath(1));
    expect(shapePath([0.6, 0.6, 0.6, 0.6, 0.6])).toBe(ringPath(0.6));
    expect(shapePath([1, 0, 0, 0, 0])).toBe(
      `M${CENTER.x} ${CENTER.y - RADIUS} ${Array(4).fill(`L${CENTER.x} ${CENTER.y}`).join(" ")} Z`,
    );
  });
});
