import { type RefObject, useEffect } from "react";
import { followMouse } from "../sky/mouse";
import { reducedMotion } from "../ui/media";

const MAX_DEG = 3.5;
const SLIDE_PX = 10;

/** The element leans towards the mouse, like a pane of glass floating in front of the sky. */
export function useTilt(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion() || typeof matchMedia !== "function" || !matchMedia("(hover: hover)").matches)
      return;
    const mouse = followMouse();
    let last = performance.now();
    let raf = requestAnimationFrame(function frame(now) {
      raf = requestAnimationFrame(frame);
      mouse.step(Math.min(0.05, Math.max(0, now - last) / 1000));
      last = now;
      const { x, y } = mouse.at;
      // At rest, no transform at all: the text stays perfectly sharp.
      el.style.transform =
        Math.abs(x) + Math.abs(y) < 0.002
          ? ""
          : `perspective(1100px) translate(${(x * SLIDE_PX).toFixed(2)}px, ${(y * SLIDE_PX).toFixed(2)}px) rotateX(${(-y * 2 * MAX_DEG).toFixed(3)}deg) rotateY(${(x * 2 * MAX_DEG).toFixed(3)}deg)`;
    });
    return () => {
      cancelAnimationFrame(raf);
      mouse.stop();
      el.style.transform = "";
    };
  }, [ref]);
}
