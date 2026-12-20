import { type RefObject, useEffect } from "react";
import { reducedMotion } from "../ui/media";

/** Degrees of tilt for a speed of 1 px/ms, and at most. */
const TILT = 12;
const MAX_TILT = 15;
/** A light spring (per second): it goes past the mark, swings back once or twice, then hangs straight. */
const STIFFNESS = 190;
const DAMPING = 9;

/** One step of the spring towards `target`: the new angle and its speed (degrees, per second). */
export function swing(angle: number, speed: number, target: number, seconds: number): [number, number] {
  const next = speed + (STIFFNESS * (target - angle) - DAMPING * speed) * seconds;
  return [angle + next * seconds, next];
}

export const tiltFor = (pxPerMs: number): number => Math.max(-MAX_TILT, Math.min(MAX_TILT, pxPerMs * TILT));

/**
 * The thing held leans into the move, the faster the more, and swings when the pointer stops. `tilt` keeps the last
 * angle, for the landing. `null`: not held.
 */
export function useSwing(body: RefObject<HTMLElement | null>, tilt: RefObject<number> | null): void {
  useEffect(() => {
    if (!tilt || reducedMotion()) return;
    let pointer: number | null = null;
    let last: number | null = null;
    let pace = 0;
    let speed = 0;
    let before = performance.now();
    tilt.current = 0;
    const follow = (e: MouseEvent | TouchEvent) => {
      pointer = "touches" in e ? (e.touches[0]?.clientX ?? pointer) : e.clientX;
    };
    let raf = requestAnimationFrame(function step(now) {
      // A slow frame does not throw the card around.
      const ms = Math.min(32, Math.max(1, now - before));
      before = now;
      const moved = pointer !== null && last !== null ? pointer - last : 0;
      last = pointer;
      pace += (moved / ms - pace) * 0.25;
      // Two half steps: steady at 30 frames a second too.
      for (let i = 0; i < 2; i++)
        [tilt.current, speed] = swing(tilt.current, speed, tiltFor(pace), ms / 2000);
      if (body.current) body.current.style.rotate = `${tilt.current.toFixed(2)}deg`;
      raf = requestAnimationFrame(step);
    });
    window.addEventListener("mousemove", follow, { passive: true });
    window.addEventListener("touchmove", follow, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("mousemove", follow);
      window.removeEventListener("touchmove", follow);
    };
  }, [body, tilt]);
}
