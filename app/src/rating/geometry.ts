import type { CriterionN, Scores } from "../domain/rating";
import { SCORE_MAX } from "../domain/rating";

/** Geometry of the notes' radar, in SVG units: one axis per criterion, the first one up, then clockwise. */
export const VIEW = { x: -16, y: 0, width: 332, height: 244 };
export const CENTER = { x: 150, y: 124 };
export const RADIUS = 96;
/** The grid: the outer pentagon, and one at 60 % (a score of 3). */
export const RINGS = [1, 0.6] as const;

export const AXES = [1, 2, 3, 4, 5] as const satisfies readonly CriterionN[];

const round = (v: number) => Math.round(v * 10) / 10;

/** The point of axis `n` at `f` (0 to 1) of the radius. */
export function axisPoint(n: CriterionN, f: number): { x: number; y: number } {
  const a = ((-90 + 72 * (n - 1)) * Math.PI) / 180;
  return { x: round(CENTER.x + RADIUS * f * Math.cos(a)), y: round(CENTER.y + RADIUS * f * Math.sin(a)) };
}

function closedPath(at: (n: CriterionN) => number): string {
  return `${AXES.map((n, i) => {
    const p = axisPoint(n, at(n));
    return `${i === 0 ? "M" : "L"}${p.x} ${p.y}`;
  }).join(" ")} Z`;
}

/** A grid pentagon at `f` of the radius. */
export const ringPath = (f: number): string => closedPath(() => f);

/** The scores' polygon (a criterion without a score stays at the centre); null when nothing is rated. */
export function scoresPath(scores: Scores): string | null {
  if (!AXES.some((n) => scores[n])) return null;
  return closedPath((n) => (scores[n] ?? 0) / SCORE_MAX);
}
