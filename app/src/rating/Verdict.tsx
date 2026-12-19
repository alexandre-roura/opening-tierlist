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
  const shown = useCountUp(avg, animate);
  const firstTier = useRef(tier?.id);
  const pop = animate || tier?.id !== firstTier.current;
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
          data-pop={pop || undefined}
          aria-hidden="true"
        >
          <span>{tier.label}</span>
        </span>
      )}
      <span className={styles.average} data-rise={animate || undefined} aria-hidden="true">
        {formatAverage(shown)}
      </span>
    </div>
  );
}
