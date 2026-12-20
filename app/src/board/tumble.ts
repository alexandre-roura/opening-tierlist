/** Where a character is: its offset from its place on the floor (y up is negative), its angle, and their speeds. */
export type Body = { x: number; y: number; angle: number; vx: number; vy: number; spin: number };

/** px/s². */
export const GRAVITY = 1700;
const BOUNCE = 0.5;
const WALL_BOUNCE = 0.6;
/** Slower than this when it lands, it stays down. */
const REST_SPEED = 130;

/** The speed that takes something `height` px up before it falls back. */
export const speedFor = (height: number) => Math.sqrt(2 * GRAVITY * height);

/** Held by the hand: it hangs, trails behind the gesture (`pull`, px/s) and swings until it is still. */
export function dangle(b: Body, pull: number, dt: number): Body {
  const goal = Math.max(-60, Math.min(60, pull * 0.06));
  const spin = b.spin + ((goal - b.angle) * 130 - b.spin * 7) * dt;
  return { ...b, spin, angle: b.angle + spin * dt };
}

/**
 * One step of a free fall between two walls (the allowed range of `x`). `hit`: the speed it has just landed at, 0
 * otherwise. `still`: at rest on the floor, upright.
 */
export function fall(
  b: Body,
  [min, max]: readonly [number, number],
  dt: number,
): { body: Body; hit: number; still: boolean } {
  let { x, y, angle, vx, vy, spin } = b;
  let hit = 0;
  vy += GRAVITY * dt;
  x += vx * dt;
  y += vy * dt;
  if (x < min || x > max) {
    x = x < min ? min : max;
    vx *= -WALL_BOUNCE;
    spin *= -WALL_BOUNCE;
  }
  if (y >= 0) {
    y = 0;
    hit = vy;
    vy = vy > REST_SPEED ? -vy * BOUNCE : 0;
    vx *= 0.7;
    spin *= 0.6;
  }
  const down = y === 0 && vy === 0;
  if (down) {
    // It rolls back onto its feet, by the shortest way.
    const upright = Math.round(angle / 360) * 360;
    spin += ((upright - angle) * 160 - spin * 14) * dt;
    vx *= Math.exp(-9 * dt);
    if (Math.abs(upright - angle) < 0.4 && Math.abs(spin) < 4 && Math.abs(vx) < 4)
      return { body: { x, y, angle: 0, vx: 0, vy: 0, spin: 0 }, hit: 0, still: true };
  }
  angle += spin * dt;
  return { body: { x, y, angle, vx, vy, spin }, hit: down && hit < REST_SPEED ? 0 : hit, still: false };
}
