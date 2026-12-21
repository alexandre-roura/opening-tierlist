import type { Theme } from "./types";

/** Réglage « Séries non vues » : tous les openings, ou seulement les classiques des séries que personne n'a vues. */
export type UnseenSeries = "all" | "classics";

const known = (t: Theme) => t.classic === true || (t.franchiseSeenBy?.length ?? 0) > 0;

/**
 * What the queue may draw and the list shows (an opening already ranked stays shown wherever it is: the caller's
 * part). A catalog where no opening says who saw it has nothing to go by: everything stays.
 */
export function poolFilter(themes: readonly Theme[], unseen: UnseenSeries): (t: Theme) => boolean {
  if (unseen === "all" || !themes.some(known)) return () => true;
  return known;
}
