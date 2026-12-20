import type { Tier, TierDef } from "./tiers";

/** Each criterion (CRITERIA, numbered 1 to 5) is rated from SCORE_MIN to SCORE_MAX. */
export const SCORE_MIN = 1;
export const SCORE_MAX = 5;

export type CriterionN = 1 | 2 | 3 | 4 | 5;
export type Score = 1 | 2 | 3 | 4 | 5;
/** The scores given to one opening so far, by criterion number. */
export type Scores = Partial<Record<CriterionN, Score>>;

const values = (scores: Scores): Score[] =>
  Object.values(scores).filter((v): v is Score => typeof v === "number");

/** Mean of the criteria rated so far; null when none is. */
export function average(scores: Scores): number | null {
  const v = values(scores);
  return v.length === 0 ? null : v.reduce((a, b) => a + b, 0) / v.length;
}

/**
 * Position of the suggested tier among `count` tiers (0 = the first, the best): the scale is spread linearly from
 * the first tier (SCORE_MAX) to the last (SCORE_MIN), and the average goes to the nearest one, a tie to the better.
 */
export function suggestIndex(avg: number, count: number): number | null {
  if (count < 1) return null;
  const clamped = Math.min(SCORE_MAX, Math.max(SCORE_MIN, avg));
  const x = ((SCORE_MAX - clamped) / (SCORE_MAX - SCORE_MIN)) * (count - 1);
  // The epsilon keeps a float like 1.5000000000000002 (an exact tie) on the better side.
  return Math.min(count - 1, Math.max(0, Math.ceil(x - 0.5 - 1e-9)));
}

/** The tier the scores point to, among the current tiers (sorted best first); null without a score. */
export function suggestTier(scores: Scores, tiers: readonly TierDef[]): TierDef | null {
  const avg = average(scores);
  if (avg === null) return null;
  const i = suggestIndex(avg, tiers.length);
  return i === null ? null : (tiers[i] ?? null);
}

/**
 * The note (average and suggested tier) is hidden until the five criteria are rated, or until the player asks for it
 * (`asked`, « Afficher la note ») with at least one score.
 */
export function isRevealed(scores: Scores, asked: boolean): boolean {
  return isComplete(scores) || (asked && average(scores) !== null);
}

/** Every criterion (1 to 5) has a score. */
export function isComplete(scores: Scores): boolean {
  return ([1, 2, 3, 4, 5] as const).every((n) => typeof scores[n] === "number");
}

/** An opening's verdict: the suggested tier once its note is complete, else null. */
export type Verdict = { themeId: string; tier: Tier | null };

/**
 * The tier whose letter pulses when the verdict goes from `prev` to `next`: the note was just revealed, or a
 * revealed note now points elsewhere. Never for another opening (one that arrives or is replayed already rated).
 */
export function verdictPulse(prev: Verdict | null, next: Verdict): Tier | null {
  if (next.tier === null || prev === null || prev.themeId !== next.themeId) return null;
  return prev.tier === next.tier ? null : next.tier;
}

const fr = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** « 3,8 ». */
export function formatAverage(avg: number): string {
  return fr.format(avg);
}

/** A stored or imported score map: criterion numbers 1–5, integer scores within the scale. */
export function isScores(v: unknown): v is Scores {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  return Object.entries(v).every(
    ([k, s]) =>
      /^[1-5]$/.test(k) && (s === undefined || (Number.isInteger(s) && s >= SCORE_MIN && s <= SCORE_MAX)),
  );
}
