import { reducedMotion } from "../ui/media";
import { pulse } from "../ui/motion";

/** The whole board, whatever its size, is back in this time; then the last tile lands. */
const FINALE_MS = 2200;
const LAND_MS = 420;
const SPRING = "cubic-bezier(0.34, 1.4, 0.64, 1)";

/**
 * Everything is ranked: the board builds itself again, tile by tile, from the last tier up to the first, whose letter
 * beats at the end. Only what is on screen: the rest of a long board stays in place.
 */
export function playFinale(board: Element): void {
  if (reducedMotion() || typeof board.animate !== "function") return;
  const inSight = (el: Element) => {
    const r = el.getBoundingClientRect();
    return r.bottom > 0 && r.top < innerHeight && r.width > 0;
  };
  const rows = [...board.querySelectorAll("[data-tier]")].reverse();
  const pieces = rows.flatMap((row) => {
    const label = row.firstElementChild;
    return [...(label ? [label] : []), ...row.querySelectorAll("[data-theme-id]")].filter(inSight);
  });
  const gap = Math.min(90, FINALE_MS / Math.max(1, pieces.length));
  pieces.forEach((el, i) => {
    el.animate(
      [
        { opacity: 0, translate: "0 -1.1rem", scale: 1.12 },
        { opacity: 1, offset: 0.45 },
        { opacity: 1, translate: "0 0", scale: 1 },
      ],
      { duration: LAND_MS, delay: i * gap, easing: SPRING, fill: "backwards" },
    );
  });
  const first = rows.at(-1)?.firstElementChild;
  if (first) setTimeout(() => pulse(first), pieces.length * gap + LAND_MS);
}
