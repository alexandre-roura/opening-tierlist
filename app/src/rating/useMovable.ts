import { type PointerEvent, type RefObject, useLayoutEffect, useRef } from "react";

/** Kept between the window's edges and what is moved. */
const EDGE = 8;
/** What keeps its own press: nothing is moved from there. */
const CONTROLS = "button, a, input, select, textarea, [role=radiogroup]";

/** Where the window was last left, from its place in the middle: it reopens there until the page is reloaded. */
let left = { x: 0, y: 0 };

/** Moves a fixed, centred window by hand (mouse or finger), from anywhere but its controls, within the screen. */
export function useMovable(ref: RefObject<HTMLElement | null>) {
  const from = useRef<{ x: number; y: number } | null>(null);

  const move = (x: number, y: number) => {
    const el = ref.current;
    if (!el) return;
    // Centred: as much room on both sides.
    const roomX = Math.max(0, (innerWidth - el.offsetWidth) / 2 - EDGE);
    const roomY = Math.max(0, (innerHeight - el.offsetHeight) / 2 - EDGE);
    left = { x: Math.min(roomX, Math.max(-roomX, x)), y: Math.min(roomY, Math.max(-roomY, y)) };
    el.style.translate = `${left.x}px ${left.y}px`;
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: once; `move` only reads the ref
  useLayoutEffect(() => {
    const place = () => move(left.x, left.y);
    place();
    addEventListener("resize", place);
    return () => removeEventListener("resize", place);
  }, []);

  const drop = (e: PointerEvent<HTMLElement>) => {
    from.current = null;
    delete e.currentTarget.dataset.moving;
  };

  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      const el = e.currentTarget;
      if (e.button !== 0 || !e.isPrimary || (e.target as Element).closest(CONTROLS)) return;
      // On its own scrollbar (a low window).
      if (e.clientX > el.getBoundingClientRect().left + el.clientLeft + el.clientWidth) return;
      el.setPointerCapture?.(e.pointerId);
      el.dataset.moving = "";
      from.current = { x: e.clientX - left.x, y: e.clientY - left.y };
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      if (from.current) move(e.clientX - from.current.x, e.clientY - from.current.y);
    },
    onPointerUp: drop,
    onPointerCancel: drop,
  };
}
