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
