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

/**
 * The sound after a volume of `level`. Zero mutes and keeps `before`, the last volume settled on: a slider dragged
 * down to zero goes through every level on its way.
 */
export function soundAt(level: number, before: number): Sound {
  return level > 0 ? { volume: Math.min(1, level), muted: false } : { volume: before, muted: true };
}
