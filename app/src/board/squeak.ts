let ctx: AudioContext | null = null;

/** One voice per character, all in the same pentatonic scale: any two go together. */
const NOTES = [659, 784, 880, 988, 1175, 740, 1319];

/**
 * The little squeak of a character being hit, made here (no file): a soft note that bends up and back, with an octave
 * on top. `out`: the long one of a character sent flying. `volume` from 0 to 1.
 */
export function squeak(voice: number, volume: number, out = false): void {
  if (volume <= 0 || typeof AudioContext !== "function") return;
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  const t = ctx.currentTime;
  const note = (NOTES[voice % NOTES.length] as number) * (0.96 + Math.random() * 0.08);
  const length = out ? 0.6 : 0.2;

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.28 * volume, t + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
  gain.connect(ctx.destination);

  for (const [type, ratio, level] of [
    ["sine", 1, 1],
    ["triangle", 2, 0.22],
  ] as const) {
    const osc = ctx.createOscillator();
    const part = ctx.createGain();
    part.gain.value = level;
    osc.type = type;
    const f = note * ratio;
    osc.frequency.setValueAtTime(f * 0.75, t);
    osc.frequency.exponentialRampToValueAtTime(f * (out ? 2.4 : 1.45), t + length * (out ? 0.8 : 0.35));
    if (!out) osc.frequency.exponentialRampToValueAtTime(f * 1.1, t + length);
    osc.connect(part).connect(gain);
    osc.start(t);
    osc.stop(t + length + 0.02);
  }
}
