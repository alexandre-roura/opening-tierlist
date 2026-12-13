import type { CriterionN, Score } from "../domain/rating";
import { db } from "./db";

/** Gives `criterion` the score `score` for this opening; the other criteria keep theirs. */
export function setScore(themeId: string, criterion: CriterionN, score: Score): Promise<void> {
  return db.transaction("rw", db.ratings, async () => {
    const row = await db.ratings.get(themeId);
    await db.ratings.put({ themeId, scores: { ...row?.scores, [criterion]: score } });
  });
}

/** Forgets every score of this opening. */
export function clearScores(themeId: string): Promise<void> {
  return db.ratings.delete(themeId);
}
