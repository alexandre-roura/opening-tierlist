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
  /** Rows become dnd-kit droppables and tiles draggables (needs a surrounding DndContext). */
  dnd?: boolean;
};

export function Board({ placements, byId, onLabel, hole, hiddenId, freshId, dnd = false }: Props) {
  return (
    <div className={styles.board}>
      {TIERS.map((tier) => (
        <TierRow
          key={tier}
          tier={tier}
          count={placements.filter((p) => p.tier === tier).length}
          placements={placements.filter((p) => p.tier === tier)}
          byId={byId}
          onLabel={onLabel}
          holeIndex={hole?.tier === tier ? hole.index : null}
          hiddenId={hiddenId}
          freshId={freshId}
          dnd={dnd}
        />
      ))}
    </div>
  );
}
