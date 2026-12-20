/** The sound the user chose. `volume` stays in ]0, 1]: silence is `muted`, so that unmuting gives the volume back. */
export type Sound = { volume: number; muted: boolean };
export const DEFAULT_SOUND: Sound = { volume: 1, muted: false };

/** The sound in a stored value; each missing or invalid part falls back to the default. */
export function readSound(value: unknown): Sound {
  const v = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
  const { volume, muted } = v;
  return {
    volume: typeof volume === "number" && volume > 0 && volume <= 1 ? volume : DEFAULT_SOUND.volume,
    muted: typeof muted === "boolean" ? muted : DEFAULT_SOUND.muted,
  };
}

/** The next round volume (a multiple of 10 %) above or below `level`, from 0 to 1. */
export function stepLevel(level: number, dir: 1 | -1): number {
  // The margin absorbs the float noise of a level already on a step (0.7 is 7.000000000000001 tenths).
  const tenths = level * 10;
  const next = dir > 0 ? Math.floor(tenths + 1e-6) + 1 : Math.ceil(tenths - 1e-6) - 1;
  return Math.min(10, Math.max(0, next)) / 10;
}

/**
 * The sound after a volume of `level`. Zero mutes and keeps `before`, the last volume settled on: a slider dragged
 * down to zero goes through every level on its way.
 */
export function soundAt(level: number, before: number): Sound {
  return level > 0 ? { volume: Math.min(1, level), muted: false } : { volume: before, muted: true };
}
