import { useLayoutEffect, useRef, useState } from "react";
import { useScores } from "../db/hooks";
import { clearScores, setScore, unsetScore } from "../db/ratings";
import { average, type CriterionN, isRevealed, type Score, type Scores, suggestTier } from "../domain/rating";
import type { Tier, TierDef } from "../domain/tiers";
import { moveReplayed, rankCurrent } from "../game/commands";
import { useUi } from "../state/ui";
import { AXES } from "./geometry";

export type Rating = {
  /** The stored scores are in. */
  loaded: boolean;
  scores: Scores;
  avg: number | null;
  /** The tier the average points to. Only shown once `revealed`. */
  tier: TierDef | null;
  revealed: boolean;
  /** How many times the note was revealed since the notes opened (0: it already was, nothing to animate). */
  reveals: number;
  rate(n: CriterionN, s: Score): void;
  /** « Sans note ». */
  unrate(n: CriterionN): void;
  /** « Effacer ». */
  clear(): void;
  /** « Afficher la note ». */
  reveal(): void;
  /** « Classer en X »: the same command as a click on that tier's letter (a replayed opening moves), then closes. */
  rank(): void;
};

/** The notes of one opening, for the three layouts (card, fullscreen panel, phone sheet). */
export function useRating(
  themeId: string,
  tiers: readonly TierDef[],
  onClose: () => void,
  onRank?: (tier: Tier) => void,
): Rating {
  const stored = useScores(themeId);
  // What was just picked shows at once, before IndexedDB answers: two quick arrow presses make two steps.
  const [picked, setPicked] = useState<{ [N in CriterionN]?: Score | undefined }>({});
  const scores = { ...stored, ...picked } as Scores;
  const loaded = stored !== undefined;
  const asked = useUi((s) => s.noteShownFor === themeId);
  const revealed = loaded && isRevealed(scores, asked);
  const tier = suggestTier(scores, tiers);

  const [reveals, setReveals] = useState(0);
  const was = useRef<boolean | null>(null);
  useLayoutEffect(() => {
    if (!loaded) return;
    if (was.current === false && revealed) setReveals((n) => n + 1);
    was.current = revealed;
  }, [loaded, revealed]);

  return {
    loaded,
    scores,
    avg: average(scores),
    tier,
    revealed,
    reveals,
    rate: (n, s) => {
      setPicked((p) => ({ ...p, [n]: s }));
      setScore(themeId, n, s).catch(console.error);
    },
    unrate: (n) => {
      setPicked((p) => ({ ...p, [n]: undefined }));
      unsetScore(themeId, n).catch(console.error);
    },
    clear: () => {
      setPicked(Object.fromEntries(AXES.map((n) => [n, undefined])));
      useUi.setState({ noteShownFor: null });
      clearScores(themeId).catch(console.error);
    },
    reveal: () => useUi.setState({ noteShownFor: themeId }),
    rank: () => {
      const ui = useUi.getState();
      if (!tier || ui.drag !== null || ui.editingTiers) return;
      if (onRank) {
        onRank(tier.id);
        onClose();
        return;
      }
      const run =
        ui.replay?.themeId === themeId
          ? moveReplayed(tier.id, undefined, themeId)
          : rankCurrent(tier.id, undefined, themeId);
      run.catch(console.error);
      onClose();
    },
  };
}
