export type Mode = "clip" | "full";
export type Range = [number, number];

export function clipRange(mode: Mode, start: number, clipLen: number, duration: number | undefined): Range {
  if (mode === "full") return [0, duration ?? 0];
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

/** Returning to clip mode: keep t if inside the window, else resume where the clip stopped. */
export function resumeClipAt(t: number, savedClipPos: number | null, range: Range): number {
  const [a, b] = range;
  return t >= a && t <= b ? t : (savedClipPos ?? a);
}
