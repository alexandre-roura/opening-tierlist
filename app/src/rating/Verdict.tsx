import { type CSSProperties, useRef } from "react";
import { formatAverage } from "../domain/rating";
import { graphemeCount, type TierDef } from "../domain/tiers";
import { useCountUp } from "./useCountUp";
import styles from "./Verdict.module.css";

type Props = {
  avg: number;
  tier: TierDef | null;
  /** The note is being revealed: the pastille pops in and the average counts up from 0. */
  animate: boolean;
  className?: string;
};

/**
 * The revealed note: the suggested tier's pastille and the average. Sizes come from `--verdict-pastille` and
 * `--verdict-average`. Screen readers get the final value at once.
 */
export function Verdict({ avg, tier, animate, className }: Props) {
  const firstTier = useRef(tier?.id);
  const changed = tier?.id !== firstTier.current;
  return (
    <div className={className ? `${styles.verdict} ${className}` : styles.verdict}>
      <span className={styles.srOnly}>
        {`Moyenne ${formatAverage(avg)}${tier ? `, suggestion : ${tier.label}` : ""}`}
      </span>
      {tier && (
        <span
          key={tier.id}
          className={styles.pastille}
          style={{ "--c": `var(--tier-${tier.color})` } as CSSProperties}
          data-suggested-tier={tier.id}
          data-long={graphemeCount(tier.label) > 2 || undefined}
          data-pop={(animate && !changed) || undefined}
          data-changed={changed || undefined}
          aria-hidden="true"
        >
          <span>{tier.label}</span>
        </span>
      )}
      <span className={styles.average} data-rise={animate || undefined} aria-hidden="true">
        <Average value={avg} fromZero={animate} />
      </span>
    </div>
  );
}

/** On its own: only this text renders while it counts. */
function Average({ value, fromZero }: { value: number; fromZero: boolean }) {
  return formatAverage(useCountUp(value, fromZero));
}
