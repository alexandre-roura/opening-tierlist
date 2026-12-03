import { generateKeyBetween } from "fractional-indexing";

/** Key to place at `index` (0 <= index <= length) among already sorted keys. */
export function keyAt(sortedKeys: string[], index: number): string {
  const i = Math.max(0, Math.min(index, sortedKeys.length));
  return generateKeyBetween(sortedKeys[i - 1] ?? null, sortedKeys[i] ?? null);
}
