import { type RefObject, useLayoutEffect, useRef } from "react";
import { reducedMotion } from "./media";

const EASE_FALLBACK = "cubic-bezier(0.2, 0.8, 0.2, 1)";

/** The --ease token (tokens.css), for the animations run from here; the DESIGN.md curve if it is not set. */
export function ease(): string {
  return getComputedStyle(document.documentElement).getPropertyValue("--ease").trim() || EASE_FALLBACK;
}

/** Runs an animation, unless the user asks for less motion (or the browser has none). */
export function animate(el: Element, frames: Keyframe[], ms: number, easing = ease()): Animation | null {
  if (reducedMotion() || typeof el.animate !== "function") return null;
  return el.animate(frames, { duration: ms, easing });
}

// Soft at both ends. With --ease over the whole beat, it would be at its largest within a frame or two: a jump.
const SWELL = "cubic-bezier(0.35, 0, 0.35, 1)";

/** One beat on what was just pressed: it took. The icon beats, not the disc around it. */
export function pulse(el: Element | null): void {
  if (!el) return;
  const frames = [{ scale: 1, easing: SWELL }, { scale: 1.16, offset: 0.4, easing: SWELL }, { scale: 1 }];
  animate(el.querySelector("svg") ?? el, frames, 320, "linear");
}

/** The element beats when `on` comes on for the same `id`: not when another opening arrives already marked. */
export function usePulse<T extends Element>(id: string, on: boolean | undefined): RefObject<T | null> {
  const ref = useRef<T>(null);
  const was = useRef({ id, on });
  useLayoutEffect(() => {
    if (on && was.current.id === id && was.current.on === false) pulse(ref.current);
    was.current = { id, on };
  }, [id, on]);
  return ref;
}
