export type Point = { x: number; y: number };
export type RowBox = { left: number; top: number; width: number };

/** Index where a dragged tile lands in a wrapped row of fixed-size tiles (tier column excluded). */
export function insertionIndex(p: Point, row: RowBox, tile: number, count: number): number {
  const perLine = Math.max(1, Math.floor(row.width / tile));
  const line = Math.max(0, Math.floor((p.y - row.top) / tile));
  const col = Math.min(perLine, Math.max(0, Math.round((p.x - row.left) / tile)));
  return Math.max(0, Math.min(count, line * perLine + col));
}

/** Real tile size in px: --tile (rem) × computed root font size. */
export function tilePx(): number {
  const root = getComputedStyle(document.documentElement);
  const raw = root.getPropertyValue("--tile").trim();
  const value = Number.parseFloat(raw);
  if (!Number.isFinite(value)) return 82.5;
  if (raw.endsWith("px")) return value;
  const font = Number.parseFloat(root.fontSize);
  return value * (Number.isFinite(font) ? font : 15);
}
