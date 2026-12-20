import { useEffect, useRef, useState } from "react";
import { reducedMotion } from "../ui/media";

/** The average counts from 0 to its value when the note is revealed; a later change goes there faster. */
export const COUNT_MS = 1100;
/** --reveal-average (tokens.css). */
export const COUNT_DELAY_MS = 550;
const CHANGE_MS = 400;

export const easeOutCubic = (p: number): number => 1 - (1 - Math.min(1, Math.max(0, p))) ** 3;

/** `target`, counted up from 0 at mount with `fromZero`, then followed from where it was. */
export function useCountUp(
  target: number,
  fromZero: boolean,
  countMs = COUNT_MS,
  delayMs = COUNT_DELAY_MS,
): number {
  const [value, setValue] = useState(() => (fromZero && !reducedMotion() ? 0 : target));
  const now = useRef(value);
  useEffect(() => {
    const from = now.current;
    if (from === target) return;
    const show = (v: number) => {
      now.current = v;
      setValue(v);
    };
    if (reducedMotion()) {
      show(target);
      return;
    }
    const ms = from === 0 ? countMs : CHANGE_MS;
    const start = performance.now() + (from === 0 ? delayMs : 0);
    let raf = requestAnimationFrame(function step() {
      const p = Math.min(1, (performance.now() - start) / ms);
      show(p === 1 ? target : from + (target - from) * easeOutCubic(p));
      if (p < 1) raf = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(raf);
  }, [target, countMs, delayMs]);
  return value;
}
