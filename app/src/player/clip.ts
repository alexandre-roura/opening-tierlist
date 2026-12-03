export type Mode = "intro" | "clip" | "full";
export const INTRO_LEN = 10;
export type Range = [number, number];

export function clipRange(mode: Mode, start: number, clipLen: number, duration: number | undefined): Range {
  if (mode === "full") return [0, duration ?? 0];
  if (mode === "intro")
    return [0, duration !== undefined && duration > 0 ? Math.min(INTRO_LEN, duration) : INTRO_LEN];
  if (duration === undefined || duration <= 0) return [start, start + clipLen];
  if (start + clipLen > duration) return [Math.max(0, duration - clipLen), duration];
  return [start, start + clipLen];
}

/** Loop only when playback leaves the window through its end, having been inside it. */
export function shouldLoop(prev: number, t: number, range: Range): boolean {
  const [a, b] = range;
  return prev >= a && prev <= b && t > b && t - prev < 2;
}

const clamp01 = (f: number) => Math.min(1, Math.max(0, f));

export function toFrac(t: number, range: Range): number {
  const [a, b] = range;
  return b > a ? clamp01((t - a) / (b - a)) : 0;
}

export function fromFrac(f: number, range: Range): number {
  const [a, b] = range;
  return a + clamp01(f) * (b - a);
}

/** Returning to a version: keep t if inside its window, else resume where that version stopped. */
export function resumeAt(t: number, saved: number | undefined, range: Range): number {
  const [a, b] = range;
  return t >= a && t <= b ? t : (saved ?? a);
}
