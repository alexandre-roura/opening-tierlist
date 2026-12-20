import { type RefObject, useLayoutEffect, useRef } from "react";
import { animate } from "./motion";

/** Neighbours make room in this time; with one that leaves, they close up in the second. */
const MOVE_MS = 150;
const FOLD_MS = 200;

type Place = { el: HTMLElement; x: number; y: number; w: number; h: number };

type Options = {
  /** The attribute that names the children to follow; the others (a hole, a header) just take their place. */
  by: string;
  /** Something else may have moved them all: only these changes are played (given how many left and came). */
  only?: (gone: number, come: number) => boolean;
  /** Their places may change without a move to play (a row grows): only a new `when` is played. */
  when?: string;
  /** One that leaves folds towards its left side (tiles side by side) or its top (rows). */
  fold: "left" | "top";
};

/**
 * The named children of `ref` glide to their new place after each change of `on`, and one that left folds away while
 * the others close up. Their places are read in the layout, never through a running animation: nothing here disturbs
 * a drag. `ref` must be positioned.
 */
export function useGlide(ref: RefObject<HTMLElement | null>, on: readonly unknown[], o: Options) {
  const last = useRef<{ width: number; when: string | undefined; places: Map<string, Place> } | null>(null);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const places = new Map<string, Place>();
    for (const el of box.children) {
      const id = el.getAttribute(o.by);
      if (id === null || !(el instanceof HTMLElement) || el.hidden) continue;
      places.set(id, { el, x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });
    }
    const was = last.current;
    last.current = { width: box.offsetWidth, when: o.when, places };
    // Another width (window, edit mode): every place changed, nothing to follow.
    if (!was || was.width !== box.offsetWidth) return;
    if (o.when !== undefined && o.when === was.when) return;

    const gone = [...was.places].filter(([id, { el }]) => !places.has(id) && !box.contains(el));
    if (o.only) {
      const come = [...places.keys()].filter((id) => !was.places.has(id)).length;
      if (!o.only(gone.length, come)) return;
    }
    const top = box.getBoundingClientRect().top;
    const seen = ({ y, h }: Place) => top + y + h > 0 && top + y < innerHeight;
    const ms = gone.length > 0 ? FOLD_MS : MOVE_MS;
    for (const [id, now] of places) {
      const before = was.places.get(id);
      if (!before || (before.x === now.x && before.y === now.y) || !(seen(now) || seen(before))) continue;
      if (o.fold === "left" && before.y !== now.y) {
        // To another line: across the whole row would be a mess.
        animate(now.el, [{ opacity: 0.3 }, { opacity: 1 }], ms);
        continue;
      }
      // Added to the one still running, so a new change goes on from where it is.
      const from = `${before.x - now.x}px ${before.y - now.y}px`;
      animate(
        now.el,
        [
          { translate: from, composite: "add" },
          { translate: "0px 0px", composite: "add" },
        ],
        ms,
      );
    }
    for (const [, place] of gone) if (seen(place)) foldAway(box, place, o.fold);
    // biome-ignore lint/correctness/useExhaustiveDependencies: `on` is the list of what moves them
  }, on);
}

/** A copy of what React just took away, where it was, folding up. */
function foldAway(box: HTMLElement, { el, x, y, w, h }: Place, fold: Options["fold"]) {
  const copy = el.cloneNode(true) as HTMLElement;
  for (const node of [copy, ...copy.querySelectorAll("*")])
    for (const { name } of [...node.attributes])
      if (name === "id" || name === "role" || name.startsWith("data-") || name.startsWith("aria-"))
        node.removeAttribute(name);
  copy.inert = true;
  copy.setAttribute("aria-hidden", "true");
  Object.assign(copy.style, {
    position: "absolute",
    left: `${x}px`,
    top: `${y}px`,
    width: `${w}px`,
    height: `${h}px`,
    margin: "0",
    pointerEvents: "none",
  });
  const to = fold === "left" ? "inset(0 100% 0 0)" : "inset(0 0 100% 0)";
  const anim = animate(copy, [{ clipPath: "inset(0)" }, { clipPath: to, opacity: 0.4 }], FOLD_MS);
  if (!anim) return;
  // First, so that the last row stays the last child.
  box.prepend(copy);
  anim.onfinish = () => copy.remove();
  anim.oncancel = () => copy.remove();
}
