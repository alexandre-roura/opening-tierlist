import { describe, expect, it } from "vitest";
import { type Body, dangle, fall, speedFor } from "./tumble";

const at = (b: Partial<Body>): Body => ({ x: 0, y: 0, angle: 0, vx: 0, vy: 0, spin: 0, ...b });
const DT = 1 / 60;
const WALLS = [-300, 300] as const;

function drop(from: Body) {
  let body = from;
  const seen: Body[] = [];
  for (let i = 0; i < 1200; i += 1) {
    const step = fall(body, WALLS, DT);
    body = step.body;
    seen.push(body);
    if (step.still) return { body, seen, steps: i };
  }
  throw new Error("never at rest");
}

describe("fall", () => {
  it("let go in the air, it falls, bounces lower, and ends on the floor, upright", () => {
    const { body, seen } = drop(at({ y: -500, angle: 200, spin: 300 }));
    expect(body).toMatchObject({ y: 0, angle: 0, vx: 0, vy: 0 });
    expect(seen.every((b) => b.y <= 0)).toBe(true);
    const first = seen.findIndex((b) => b.y === 0);
    const bounce = Math.min(...seen.slice(first).map((b) => b.y));
    expect(bounce).toBeLessThan(-40);
    expect(bounce).toBeGreaterThan(-250);
  });

  it("thrown, it flies that way and never leaves by the sides", () => {
    const { body, seen } = drop(at({ y: -200, vx: 2500, vy: -900 }));
    expect(Math.max(...seen.map((b) => b.x))).toBe(300);
    expect(Math.min(...seen.map((b) => b.x))).toBeGreaterThanOrEqual(-300);
    expect(body.y).toBe(0);
  });

  it("speedFor gives the height asked for", () => {
    const { seen } = drop(at({ vy: -speedFor(400) }));
    expect(Math.min(...seen.map((b) => b.y))).toBeGreaterThan(-401);
    expect(Math.min(...seen.map((b) => b.y))).toBeLessThan(-370);
  });
});

it("held, it trails behind the gesture, then swings back past the vertical", () => {
  let b = at({});
  for (let i = 0; i < 15; i += 1) b = dangle(b, 900, DT);
  expect(b.angle).toBeGreaterThan(15);
  const after: number[] = [];
  for (let i = 0; i < 180; i += 1) {
    b = dangle(b, 0, DT);
    after.push(b.angle);
  }
  expect(Math.min(...after)).toBeLessThan(-3);
  expect(Math.abs(b.angle)).toBeLessThan(0.5);
});
