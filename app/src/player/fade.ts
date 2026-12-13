/** Length of the fade between two openings (the video's opacity transition in PlayerCard.module.css matches it). */
export const FADE_MS = 300;

/** Fade length: none when the user asked for reduced motion (the sound then cuts at once). */
export const fadeMs = (reducedMotion: boolean): number => (reducedMotion ? 0 : FADE_MS);

/** Level `elapsed` ms into a linear ramp from `from` to `to` lasting `ms`. */
export function ramp(from: number, to: number, elapsed: number, ms: number): number {
  if (ms <= 0 || elapsed >= ms) return to;
  if (elapsed <= 0) return from;
  return from + ((to - from) * elapsed) / ms;
}
