import type { Theme } from "../catalog/types";
import type { Placement } from "../db/db";
import type { Tier } from "../domain/tiers";
import styles from "./Board.module.css";
import { Tile } from "./Tile";

type Props = {
  tier: Tier;
  count: number;
  placements: Placement[];
  byId: Map<string, Theme>;
  onLabel?: (tier: Tier) => void;
  holeIndex?: number | null;
  freshId?: string | null;
};

export function TierRow({ tier, count, placements, byId, onLabel, holeIndex, freshId }: Props) {
  const children = placements.map((p) => (
    <Tile key={p.themeId} placement={p} theme={byId.get(p.themeId)} fresh={p.themeId === freshId} />
  ));
  if (holeIndex != null) {
    children.splice(
      Math.max(0, Math.min(holeIndex, children.length)),
      0,
      <div key="__hole" data-hole className={styles.hole} />,
    );
  }
  const inner = (
    <>
      <span className={styles.letter}>{tier}</span>
      <small className={styles.count}>{count}</small>
    </>
  );
  return (
    <div
      className={styles.row}
      data-tier={tier}
      style={{ "--c": `var(--color-tier-${tier.toLowerCase()})` } as React.CSSProperties}
    >
      {onLabel ? (
        <button
          type="button"
          className={styles.label}
          aria-label={`Classer en ${tier}`}
          onClick={() => onLabel(tier)}
        >
          {inner}
        </button>
      ) : (
        <div className={styles.label}>{inner}</div>
      )}
      <div className={styles.tiles} data-tiles>
        {children}
      </div>
    </div>
  );
}
