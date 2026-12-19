import { useId } from "react";
import { CRITERIA } from "../content/media";
import { ScoreScale } from "./ScoreScale";
import type { Rating } from "./useRating";

type Props = { rating: Rating; rowClass?: string; nameClass?: string; scaleClass?: string };

/** The five criteria, one row each: the name, then its 1–5 scale. */
export function ScoreRows({ rating, rowClass, nameClass, scaleClass }: Props) {
  const id = useId();
  return CRITERIA.map((c) => (
    <div key={c.n} className={rowClass}>
      <span id={`${id}-${c.n}`} className={nameClass}>
        {c.short}
      </span>
      <ScoreScale
        labelledBy={`${id}-${c.n}`}
        value={rating.scores[c.n]}
        onPick={(s) => {
          if (s !== rating.scores[c.n]) rating.rate(c.n, s);
        }}
        className={scaleClass}
      />
    </div>
  ));
}
