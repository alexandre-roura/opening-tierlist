import type { Box, Spot } from "./bubbles";

/** How big the lit bubble gets. */
export const LIT_SCALE = 1.7;
/** It stays lit, then its light leaves for a neighbour. */
const HOLD_S = 2.6;
const TRAVEL_S = 0.8;
/** The mouse draws the bubbles around it. */
const PULL_REACH = 230;
const PULL = 16;
const GAP = 8;
/** Springs: how hard they pull back, how fast they calm down. */
const MOVE = { pull: 70, calm: 12 };
const GROW = { pull: 95, calm: 13.5 };

export type Body = { x: number; y: number; vx: number; vy: number; scale: number; grow: number };
type Point = { x: number; y: number };
type Room = { width: number; height: number; card: Box };

/** The light that goes from bubble to bubble along the links: on one (`on`), or on its way (`part`, 0 to 1). */
export type Light = { on: number; from: number; to: number; part: number; since: number };
export const noLight = (): Light => ({ on: -1, from: -1, to: -1, part: 0, since: 0 });

/** The next moment of the light. `pick`: a number from 0 to 1, to choose among the neighbours. */
export function stepLight(
  light: Light,
  now: number,
  links: readonly (readonly [number, number])[],
  alive: readonly number[],
  pick: () => number,
): Light {
  const among = (list: readonly number[]) => list[Math.floor(pick() * list.length)] ?? -1;
  if (light.to >= 0) {
    const part = (now - light.since) / TRAVEL_S;
    return part < 1 ? { ...light, part } : { on: light.to, from: light.from, to: -1, part: 0, since: now };
  }
  if (light.on < 0)
    return now - light.since < HOLD_S / 2 ? light : { ...light, on: among(alive), since: now };
  if (now - light.since < HOLD_S) return light;
  const near = links.flatMap(([a, b]) => (a === light.on ? [b] : b === light.on ? [a] : []));
  // Not straight back, unless it is a dead end.
  const ahead = near.filter((i) => i !== light.from);
  const to = among(ahead.length > 0 ? ahead : near);
  // Alone in the sky: it goes out, and another one lights up later.
  if (to < 0) return { ...noLight(), since: now };
  return { on: -1, from: light.on, to, part: 0, since: now };
}

/** The bubble under the mouse, or -1. */
export function bubbleAt(
  point: Point | null,
  spots: readonly (Spot | null)[],
  bodies: readonly Body[],
): number {
  if (!point) return -1;
  return bodies.findIndex((b, i) => {
    const spot = spots[i];
    return spot != null && Math.hypot(b.x - point.x, b.y - point.y) < (spot.size / 2) * b.scale + 4;
  });
}

/** Where a lit bubble of radius `r` goes: whole on the screen, and off the card. */
function inTheClear({ x, y }: Point, r: number, { width, height, card }: Room): Point {
  const cx = Math.max(r, Math.min(width - r, x));
  const cy = Math.max(r, Math.min(height - r, y));
  const out = [
    { x: card.left - r, y: cy },
    { x: card.right + r, y: cy },
    { x: cx, y: card.top - r },
    { x: cx, y: card.bottom + r },
  ];
  if (cx <= card.left - r || cx >= card.right + r || cy <= card.top - r || cy >= card.bottom + r)
    return { x: cx, y: cy };
  const fits = out.filter((p) => p.x >= r && p.x <= width - r && p.y >= r && p.y <= height - r);
  const far = (p: Point) => Math.hypot(p.x - cx, p.y - cy);
  return fits.sort((a, b) => far(a) - far(b))[0] ?? { x: cx, y: cy };
}

/**
 * One step of the bubbles, in place: each is held to its `home` by a spring; the `lit` one grows and makes room for
 * itself; those near the mouse lean towards it.
 */
export function stepSwarm(
  bodies: Body[],
  spots: readonly (Spot | null)[],
  homes: readonly (Point | null)[],
  lit: number,
  mouse: Point | null,
  room: Room,
  dt: number,
): void {
  const star = bodies[lit];
  const starSpot = spots[lit];
  const starR = star && starSpot ? (starSpot.size / 2) * star.scale : 0;
  bodies.forEach((b, i) => {
    const spot = spots[i];
    const home = homes[i];
    if (!spot || !home) return;
    let { x, y } = home;
    if (i === lit) ({ x, y } = inTheClear(home, (spot.size / 2) * LIT_SCALE + GAP, room));
    else {
      if (mouse) {
        const dx = mouse.x - home.x;
        const dy = mouse.y - home.y;
        const d = Math.hypot(dx, dy);
        if (d > 1 && d < PULL_REACH) {
          const pull = Math.sin((d / PULL_REACH) * Math.PI) * PULL;
          x += (dx / d) * pull;
          y += (dy / d) * pull;
        }
      }
      if (star) {
        const dx = x - star.x;
        const dy = y - star.y;
        const d = Math.hypot(dx, dy) || 1;
        const clear = starR + spot.size / 2 + GAP;
        if (d < clear) {
          x = star.x + (dx / d) * clear;
          y = star.y + (dy / d) * clear;
        }
      }
    }
    b.vx += ((x - b.x) * MOVE.pull - b.vx * MOVE.calm) * dt;
    b.vy += ((y - b.y) * MOVE.pull - b.vy * MOVE.calm) * dt;
    b.grow += (((i === lit ? LIT_SCALE : 1) - b.scale) * GROW.pull - b.grow * GROW.calm) * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.scale += b.grow * dt;
  });
}
