import type { Theme } from "../catalog/types";
import type { Placement } from "../db/db";
import { TIERS, type Tier } from "../domain/tiers";
import styles from "./Board.module.css";
import { TierRow } from "./TierRow";

type Props = {
  placements: Placement[];
  byId: Map<string, Theme>;
  onLabel?: (tier: Tier) => void;
  hole?: { tier: Tier; index: number } | null;
  hiddenId?: string | null;
  freshId?: string | null;
};

export function Board({ placements, byId, onLabel, hole, hiddenId, freshId }: Props) {
  return (
    <div className={styles.board}>
      {TIERS.map((tier) => (
        <TierRow
          key={tier}
          tier={tier}
          count={placements.filter((p) => p.tier === tier).length}
          placements={placements.filter((p) => p.tier === tier && p.themeId !== hiddenId)}
          byId={byId}
          onLabel={onLabel}
          holeIndex={hole?.tier === tier ? hole.index : null}
          freshId={freshId}
        />
      ))}
    </div>
  );
}
