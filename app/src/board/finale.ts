import { reducedMotion } from "../ui/media";
import { pulse } from "../ui/motion";
import { mirrorClip } from "./clip";
import { playParty, preloadParty } from "./party";
import party from "./party.module.css";

/** The board empties first, as the page goes down to its last line. */
const EMPTY_MS = 450;
/** A short board is back in about 2 s; a long one takes more, as the page climbs with it. */
const SHORT_MS = 2200;
const LONG_MS = 6000;
const MAX_GAP_MS = 90;
/** A breath before each tier, so that they come one by one. */
const TIER_GAP_MS = 160;
const LAND_MS = 520;
/** Comes down fast, squashes a touch, settles. */
const DROP = "cubic-bezier(0.3, 1.3, 0.5, 1)";
const STOPS = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

type Piece = { el: Element; y: number; x: number; tier: number; letter: boolean };

/** The letters and tiles in the order they come back: from the last line up, left to right. */
function piecesOf(rows: Element[]): Piece[] {
  return rows
    .flatMap((row, tier) => {
      const at = (el: Element, letter: boolean): Piece => {
        const r = el.getBoundingClientRect();
        return { el, y: r.top + scrollY, x: letter ? -1 : r.left, tier, letter };
      };
      const tiles = [...row.querySelectorAll("[data-theme-id]")].map((el) => at(el, false));
      const label = row.firstElementChild;
      // A tier's letter lands with its first line to come back, the lowest.
      return label ? [{ ...at(label, true), y: tiles.at(-1)?.y ?? at(label, true).y }, ...tiles] : tiles;
    })
    .sort((a, b) => b.tier - a.tier || b.y - a.y || a.x - b.x);
}

/**
 * Everything is ranked: the top 1 starts in the player, its clip filling the background, while the board empties and
 * builds itself again line by line, from the last tier up to the first, whose letter beats before the party. The page
 * climbs along when the board is taller than it. Any gesture completes the board at once; Escape stops there.
 */
export function playFinale(board: Element): void {
  if (reducedMotion() || typeof board.animate !== "function") return;
  const stickers = preloadParty();
  const html = document.documentElement;
  const clip = document.createElement("canvas");
  clip.className = party.behind as string;
  clip.setAttribute("aria-hidden", "true");
  document.body.append(clip);
  html.dataset.finale = "";
  const stopClip = mirrorClip(clip);
  const over = (partying: boolean) => {
    stopClip();
    if (!partying) delete html.dataset.clip;
    clip.remove();
    delete html.dataset.finale;
  };
  // The first opening of the first tier, as a click on its tile.
  board.querySelector<HTMLElement>("[data-theme-id][data-replayable]")?.click();
  // Its card takes its room above the board before anything is measured.
  requestAnimationFrame(() => requestAnimationFrame(() => rebuild(board, stickers, over)));
}

function rebuild(board: Element, stickers: HTMLImageElement[], over: (partying: boolean) => void): void {
  const rows = [...board.querySelectorAll("[data-tier]")];
  const first = rows[0]?.firstElementChild;
  const pieces = piecesOf(rows);
  const from = scrollY;
  const bottom = Math.max(0, board.getBoundingClientRect().bottom + scrollY - innerHeight);
  const total = Math.min(pieces.length * MAX_GAP_MS, LONG_MS, SHORT_MS + bottom * 1.6);
  const gap = total / Math.max(1, pieces.length);

  let delay = EMPTY_MS + 80;
  const landing = pieces.map((p, i) => {
    if (i > 0) delay += gap + (pieces[i - 1]?.tier === p.tier ? 0 : TIER_GAP_MS);
    return delay;
  });
  const end = delay + LAND_MS;

  const emptied = pieces.map(({ el }) =>
    el.animate([{ opacity: 1 }, { opacity: 0, scale: 0.94 }], { duration: EMPTY_MS * 0.7, fill: "forwards" }),
  );
  const built = pieces.map(({ el, letter }, i) =>
    el.animate(
      letter
        ? [
            { opacity: 0, translate: "-100% 0", scale: 1 },
            { opacity: 1, offset: 0.3 },
            { opacity: 1, translate: "0 0", scale: 1 },
          ]
        : [
            { opacity: 0, translate: "0 -1.8rem", rotate: i % 2 ? "7deg" : "-7deg", scale: 1.16 },
            { opacity: 1, offset: 0.35 },
            { opacity: 1, translate: "0 0", rotate: "0deg", scale: 1 },
          ],
      { duration: LAND_MS, delay: landing[i], easing: DROP, fill: "forwards" },
    ),
  );

  const start = performance.now();
  let raf = 0;
  let next = 0;
  let y = bottom;
  const finish = (complete: boolean, celebrate = true) => {
    cancelAnimationFrame(raf);
    for (const type of STOPS) removeEventListener(type, stop);
    // Back to the page's own styles, where every piece is in place.
    for (const a of [...emptied, ...built]) a.cancel();
    if (complete && bottom > 0 && board.isConnected) scrollTo({ top: 0, behavior: "smooth" });
    // The page was left meanwhile, or Escape: nothing to celebrate.
    if (!board.isConnected || !celebrate) {
      over(false);
      return;
    }
    if (first) pulse(first);
    // Not on the gesture that has just cut it short: it would end this too. The night then covers the clip behind.
    setTimeout(() => board.isConnected && playParty(stickers, board), 60);
    setTimeout(() => over(board.isConnected), 1200);
  };
  const stop = (e: Event) => finish(false, !(e instanceof KeyboardEvent && e.key === "Escape"));
  for (const type of STOPS) addEventListener(type, stop, { passive: true });
  raf = requestAnimationFrame(function step(now) {
    const t = now - start;
    if (!board.isConnected || t >= end) {
      finish(true);
      return;
    }
    if (bottom > 0) {
      if (t < EMPTY_MS) {
        const p = Math.max(0, t / EMPTY_MS);
        scrollTo(0, from + (bottom - from) * p * p * (3 - 2 * p));
      } else {
        // The line being laid stays just under the middle, the page gliding after it.
        while (next < pieces.length - 1 && (landing[next + 1] as number) <= t) next += 1;
        const line = (pieces[next] as Piece).y - innerHeight * 0.55;
        // Home in time, whatever is above the board.
        const goal = t > end - LAND_MS - 300 ? 0 : Math.min(bottom, Math.max(0, line));
        y += (goal - y) * 0.07;
        scrollTo(0, y);
      }
    }
    raf = requestAnimationFrame(step);
  });
}
