import type { MouseEvent } from "react";

/** Kept free between a menu and the edges of the screen (px). */
const EDGE = 8;

/** Where to put `el`, a fixed element asked for at this point, so that all of it stays inside the screen. */
export function inScreen(el: HTMLElement, x: number, y: number): { left: string; top: string } {
  const keep = (v: number, size: number, screen: number) =>
    `${Math.max(EDGE, Math.min(v, screen - size - EDGE))}px`;
  return {
    left: keep(x, el.offsetWidth, document.documentElement.clientWidth),
    top: keep(y, el.offsetHeight, innerHeight),
  };
}

/**
 * Where a menu was asked for; from the keyboard, under the element itself. Told apart on the element pressed: in
 * fullscreen, the video is not where its card is.
 */
export function menuPoint(e: MouseEvent<HTMLElement>): { x: number; y: number } {
  const r =
    e.target instanceof Element ? e.target.getBoundingClientRect() : e.currentTarget.getBoundingClientRect();
  const { clientX: x, clientY: y } = e;
  const inside = x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  return inside ? { x, y } : { x: r.left, y: r.bottom };
}
