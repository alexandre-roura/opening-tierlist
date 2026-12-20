import { reducedMotion } from "../ui/media";
import { animate } from "../ui/motion";

const MS = 250;

type Box = { left: number; top: number; width: number; height: number };
/** The list just before a row opens or closes: where each row is, and the picture of that one (`data-frame`). */
export type ListShot = { tops: Map<string, number>; height: number; frame: Box | null };

const idOf = (item: Element) => item.getAttribute("data-theme-id") ?? "";
const frameOf = (item: Element) => item.querySelector("[data-frame]");
const inside = (item: Element, el: Element): Box => {
  const a = item.getBoundingClientRect();
  const b = el.getBoundingClientRect();
  return { left: b.left - a.left, top: b.top - a.top, width: b.width, height: b.height };
};

export function shoot(list: HTMLElement, item: HTMLElement): ListShot | null {
  if (reducedMotion()) return null;
  const frame = frameOf(item);
  return {
    tops: new Map([...list.children].map((el) => [idOf(el), el.getBoundingClientRect().top])),
    height: item.getBoundingClientRect().height,
    frame: frame && inside(item, frame),
  };
}

/**
 * From that shot to the list as it is now: the picture goes from its old place to its new one (the thumbnail grows
 * into the video, or back), the rest of the row is uncovered, and the other rows glide. `page` follows the scroll.
 */
export function grow(page: HTMLElement, list: HTMLElement, item: HTMLElement, was: ListShot): void {
  const top = item.getBoundingClientRect().top;
  const height = item.getBoundingClientRect().height;
  const from = was.tops.get(idOf(item));
  const frame = frameOf(item);
  if (from === undefined || !frame) return;

  // Read everything first, then animate.
  const moves: [Element, number][] = [];
  for (const el of list.children) {
    const before = was.tops.get(idOf(el));
    if (el === item || before === undefined) continue;
    const now = el.getBoundingClientRect().top;
    const by = before - from - (now - top);
    const seen = (y: number) => y > -height && y < innerHeight;
    if (Math.abs(by) > 1 && (seen(now) || seen(before))) moves.push([el, by]);
  }
  const to = inside(item, frame);

  if (Math.abs(from - top) > 1) animate(page, [{ translate: `0 ${from - top}px` }, { translate: "0 0" }], MS);
  for (const [el, by] of moves) animate(el, [{ translate: `0 ${by}px` }, { translate: "0 0" }], MS);
  const cut = height - was.height;
  animate(item, [{ clipPath: `inset(0 0 ${cut}px 0)` }, { clipPath: "inset(0)" }], MS);
  if (!was.frame || to.width === 0) return;
  const { left, top: y, width } = was.frame;
  animate(
    frame,
    [
      {
        transformOrigin: "0 0",
        transform: `translate(${left - to.left}px, ${y - to.top}px) scale(${width / to.width})`,
      },
      { transformOrigin: "0 0", transform: "none" },
    ],
    MS,
  );
}

/** The thumbnail stays over the video while it grows, then uncovers it: no black in between. */
export function coverVideo(item: HTMLElement, src: string): void {
  const frame = frameOf(item);
  if (!frame || frame instanceof HTMLImageElement || reducedMotion()) return;
  const img = document.createElement("img");
  img.src = src;
  img.alt = "";
  img.style.cssText = "position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none";
  const anim = animate(img, [{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], MS * 2);
  if (!anim) return;
  frame.append(img);
  anim.onfinish = () => img.remove();
}
