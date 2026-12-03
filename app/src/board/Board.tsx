import type { Theme } from "../catalog/types";
import type { Placement } from "../db/db";
import type { Tier, TierDef } from "../domain/tiers";
import styles from "./Board.module.css";
import { TierRow } from "./TierRow";

type Props = {
  /** Rows, top to bottom (sorted by `order`). */
  tiers: readonly TierDef[];
  placements: Placement[];
  byId: Map<string, Theme>;
  onLabel?: (tier: Tier) => void;
  hole?: { tier: Tier; index: number } | null;
  hiddenId?: string | null;
  freshId?: string | null;
  /** Rows become dnd-kit droppables and tiles draggables (needs a surrounding DndContext). */
  dnd?: boolean;
};

export function Board({ tiers, placements, byId, onLabel, hole, hiddenId, freshId, dnd = false }: Props) {
  return (
    <div className={styles.board}>
      {tiers.map((tier) => (
        <TierRow
          key={tier.id}
          tier={tier}
          placements={placements.filter((p) => p.tier === tier.id)}
          byId={byId}
          onLabel={onLabel}
          holeIndex={hole?.tier === tier.id ? hole.index : null}
          hiddenId={hiddenId}
          freshId={freshId}
          dnd={dnd}
        />
      ))}
    </div>
  );
}
