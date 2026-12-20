import { describe, expect, it } from "vitest";
import { type Body, bubbleAt, LIT_SCALE, noLight, stepLight, stepSwarm } from "./swarm";

const DT = 1 / 60;
const room = { width: 1000, height: 800, card: { left: 300, top: 200, right: 700, bottom: 600 } };
const spot = (x: number, y: number, size = 50) => ({ x, y, size });
const bodyAt = ({ x, y }: { x: number; y: number }): Body => ({ x, y, vx: 0, vy: 0, scale: 1, grow: 0 });

function run(
  spots: ReturnType<typeof spot>[],
  lit: number,
  mouse: { x: number; y: number } | null,
  seconds: number,
) {
  const bodies = spots.map(bodyAt);
  for (let i = 0; i < seconds * 60; i += 1) stepSwarm(bodies, spots, spots, lit, mouse, room, DT);
  return bodies as [Body, ...Body[]];
}

describe("stepSwarm", () => {
  it("the lit bubble grows and pushes its neighbour aside, without covering it", () => {
    const [a, b] = run([spot(100, 100), spot(160, 100)], 0, null, 3) as [Body, Body];
    expect(a.scale).toBeCloseTo(LIT_SCALE, 2);
    expect(b.x - a.x).toBeGreaterThan(25 * LIT_SCALE + 25);
    expect(b.scale).toBeCloseTo(1, 2);
  });

  it("it stays whole on the screen and off the card", () => {
    const [edge] = run([spot(30, 30)], 0, null, 3);
    expect(Math.min(edge.x, edge.y)).toBeGreaterThanOrEqual(25 * LIT_SCALE);
    const [side] = run([spot(270, 400)], 0, null, 3);
    expect(side.x + 25 * LIT_SCALE).toBeLessThanOrEqual(300);
  });

  it("near the mouse, it leans towards it; far away, it does not move", () => {
    const [near, far] = run([spot(100, 100), spot(900, 700)], -1, { x: 200, y: 100 }, 3) as [Body, Body];
    expect(near.x).toBeGreaterThan(108);
    expect(far.x).toBeCloseTo(900, 3);
  });
});

it("bubbleAt: the one under the mouse", () => {
  const spots = [null, spot(100, 100), spot(300, 100)];
  const bodies = spots.map((s) => bodyAt(s ?? { x: 0, y: 0 }));
  expect(bubbleAt({ x: 310, y: 105 }, spots, bodies)).toBe(2);
  expect(bubbleAt({ x: 1, y: 1 }, spots, bodies)).toBe(-1);
  expect(bubbleAt(null, spots, bodies)).toBe(-1);
});

describe("stepLight", () => {
  const links = [
    [0, 1],
    [1, 2],
  ] as const;

  it("goes from neighbour to neighbour along the links, and comes back only from a dead end", () => {
    const seen: number[] = [];
    let light = { ...noLight(), on: 0 };
    for (let t = 0; t < 16; t += DT) {
      light = stepLight(light, t, links, [0, 1, 2], () => 0);
      if (light.on >= 0 && light.on !== seen.at(-1)) seen.push(light.on);
    }
    expect(seen.slice(0, 5)).toEqual([0, 1, 2, 1, 0]);
  });

  it("no neighbour: it goes out, then another bubble lights up", () => {
    let light = stepLight({ ...noLight(), on: 0 }, 3, [], [0, 1], () => 0);
    expect(light.on).toBe(-1);
    light = stepLight(light, 5, [], [0, 1], () => 0.9);
    expect(light.on).toBe(1);
  });
});
