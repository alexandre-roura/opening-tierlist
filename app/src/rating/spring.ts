/** A light spring: there in about 0.2s, a few percent past the mark, at rest by 0.4s. */
const STIFFNESS = 320;
const DAMPING = 24;
/** Small fixed steps: the same motion at 60 or 144 Hz, and stable after a long frame. */
const STEP = 1 / 240;
const REST = 0.001;

export type Spring = { at: number; speed: number };

/** Moves `s` towards `target` for `dt` seconds, in place; false once at rest there. */
export function advance(s: Spring, target: number, dt: number): boolean {
  for (let left = dt; left > 1e-6; left -= STEP) {
    const h = Math.min(STEP, left);
    s.speed += (STIFFNESS * (target - s.at) - DAMPING * s.speed) * h;
    s.at += s.speed * h;
  }
  if (Math.abs(target - s.at) > REST || Math.abs(s.speed) > REST * 10) return true;
  s.at = target;
  s.speed = 0;
  return false;
}
