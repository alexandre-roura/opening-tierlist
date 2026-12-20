import { type PointerEvent, type RefObject, useRef, useState } from "react";
import { animate } from "../ui/motion";

/** Let go beyond this (px), the swipe acts. */
export const SWIPE_PX = 72;
/** Before this, it is still a tap or a scroll. */
const SLOP_PX = 10;

export type Swipe = { side: "left" | "right"; armed: boolean };

/** Past the mark the row follows less and less: there is nothing further. */
export const resist = (dx: number): number => {
  const over = Math.abs(dx) - SWIPE_PX;
  return over <= 0 ? dx : Math.sign(dx) * (SWIPE_PX + over * 0.3);
};

/**
 * A finger slides the row sideways (`ref`), and letting go past the mark acts. Up and down stays the page's scroll
 * (`touch-action: pan-y`: the browser then cancels the pointer). The mouse keeps its click.
 */
export function useSwipe(ref: RefObject<HTMLElement | null>, act: (side: Swipe["side"]) => void) {
  const [swipe, setSwipe] = useState<Swipe | null>(null);
  const start = useRef<{ id: number; x: number; y: number; on: boolean } | null>(null);
  const swiped = useRef(false);

  const settle = () => {
    const el = ref.current;
    start.current = null;
    if (!el) return;
    const from = el.style.translate;
    el.style.translate = "";
    const anim = from ? animate(el, [{ translate: from }, { translate: "0 0" }], 250) : null;
    if (anim) anim.onfinish = () => start.current === null && setSwipe(null);
    else setSwipe(null);
  };

  const handlers = {
    onPointerDown: (e: PointerEvent) => {
      swiped.current = false;
      if (e.pointerType !== "touch" || !e.isPrimary) return;
      start.current = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false };
    },
    onPointerMove: (e: PointerEvent) => {
      const s = start.current;
      if (!s || s.id !== e.pointerId) return;
      const dx = e.clientX - s.x;
      if (!s.on) {
        const dy = Math.abs(e.clientY - s.y);
        if (Math.abs(dx) < SLOP_PX && dy < SLOP_PX) return;
        if (Math.abs(dx) <= dy) {
          start.current = null;
          return;
        }
        s.on = true;
        swiped.current = true;
      }
      const side = dx > 0 ? "right" : "left";
      const armed = Math.abs(dx) >= SWIPE_PX;
      setSwipe((cur) => (cur?.side === side && cur.armed === armed ? cur : { side, armed }));
      if (ref.current) ref.current.style.translate = `${resist(dx)}px 0`;
    },
    onPointerUp: (e: PointerEvent) => {
      const s = start.current;
      if (!s || s.id !== e.pointerId) return;
      const dx = e.clientX - s.x;
      if (s.on && Math.abs(dx) >= SWIPE_PX) act(dx > 0 ? "right" : "left");
      if (s.on) {
        settle();
        // The click, if there is one, comes at once.
        setTimeout(() => {
          swiped.current = false;
        }, 100);
      }
      start.current = null;
    },
    onPointerCancel: () => {
      if (start.current?.on) settle();
      start.current = null;
    },
  };
  /** The click that may follow a swipe is not one. */
  const wasSwipe = () => swiped.current;
  return { swipe, handlers, wasSwipe };
}
