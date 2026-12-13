import type { Theme } from "./model.ts";

export const DEFAULT_HIGHLIGHT = 45;
/** Extrait le plus long réglable dans l'app (30 s). */
export const MAX_CLIP = 30;

export function defaultHighlight(duration?: number): number {
  if (duration === undefined || duration <= 0) return DEFAULT_HIGHLIGHT;
  return Math.max(0, Math.min(DEFAULT_HIGHLIGHT, Math.floor(duration - MAX_CLIP)));
}

/** Moment fort d'un opening : la curation gagne, sinon le défaut. */
export function resolveHighlight(manual: number | undefined, duration?: number): Theme["highlight"] {
  if (manual !== undefined) return { start: manual, source: "manual" };
  return { start: defaultHighlight(duration), source: "default" };
}
