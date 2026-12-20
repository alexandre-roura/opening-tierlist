import { reducedMotion } from "../ui/media";
import { pulse } from "../ui/motion";

/** A board in sight is back in about 2 s; a long one takes more, as the page climbs with it. */
const SHORT_MS = 2200;
const LONG_MS = 5200;
const MAX_GAP_MS = 90;
const LAND_MS = 420;
const SPRING = "cubic-bezier(0.34, 1.4, 0.64, 1)";
const STOPS = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/**
 * Everything is ranked: the board builds itself again, line by line, from the last tier up to the first, whose letter
 * beats at the end. The page climbs along when the board is taller than it; any gesture ends it all at once.
 */
export function playFinale(board: Element): void {
  if (reducedMotion() || typeof board.animate !== "function") return;
  const rows = [...board.querySelectorAll("[data-tier]")];
  const first = rows[0]?.firstElementChild;
  const top = board.getBoundingClientRect().top + scrollY;
  const pieces = rows
    .flatMap((row) => {
      const label = row.firstElementChild;
      const tiles = [...row.querySelectorAll("[data-theme-id]")];
      const last = tiles.at(-1) ?? row;
      // A tier's letter lands with its first line to come back, the lowest.
      const labels = label ? [{ el: label, y: last.getBoundingClientRect().top + scrollY, x: -1 }] : [];
      return [
        ...labels,
        ...tiles.map((el) => {
          const r = el.getBoundingClientRect();
          return { el, y: r.top + scrollY, x: r.left };
        }),
      ];
    })
    .sort((a, b) => b.y - a.y || a.x - b.x);
  const bottom = top + board.getBoundingClientRect().height;
  const beyond = Math.max(0, bottom - innerHeight);
  const total = Math.min(pieces.length * MAX_GAP_MS, LONG_MS, SHORT_MS + beyond * 1.5);
  const gap = total / Math.max(1, pieces.length);
  const running = pieces.map(({ el }, i) =>
    el.animate(
      [
        { opacity: 0, translate: "0 -1.1rem", scale: 1.12 },
        { opacity: 1, offset: 0.45 },
        { opacity: 1, translate: "0 0", scale: 1 },
      ],
      { duration: LAND_MS, delay: i * gap, easing: SPRING, fill: "backwards" },
    ),
  );

  const start = performance.now();
  let raf = 0;
  const end = () => {
    cancelAnimationFrame(raf);
    for (const type of STOPS) removeEventListener(type, stop);
  };
  const stop = () => {
    for (const a of running) a.finish();
    end();
  };
  for (const type of STOPS) addEventListener(type, stop, { passive: true });
  if (beyond > 0) scrollTo(0, bottom);
  raf = requestAnimationFrame(function step(now) {
    const p = Math.min(1, (now - start) / (total + LAND_MS));
    // Eased at both ends, so that it neither jerks off nor stops dead.
    if (beyond > 0) scrollTo(0, beyond * (1 - p * p * (3 - 2 * p)));
    if (p < 1) {
      raf = requestAnimationFrame(step);
      return;
    }
    end();
    if (first) pulse(first);
  });
}
