import type { ReactNode } from "react";
import type { Theme } from "../catalog/types";
import type { Placement } from "../db/db";
import type { Tier, TierDef } from "../domain/tiers";
import styles from "./Board.module.css";
import { type LabelVerb, TierRow } from "./TierRow";

type Props = {
  /** Rows, top to bottom (sorted by `order`). */
  tiers: readonly TierDef[];
  placements: Placement[];
  byId: Map<string, Theme>;
  onLabel?: (tier: Tier) => void;
  /** The tier letters' accessible name: « Classer en X », or « Déplacer en X » while a ranked opening is replayed. */
  labelVerb?: LabelVerb;
  hole?: { tier: Tier; index: number } | null;
  hiddenId?: string | null;
  freshId?: string | null;
  /** Edit mode: renders each tier's editor in place of its tier cell (no rank button). */
  editor?: (tier: TierDef, index: number) => ReactNode;
  /** Rows become dnd-kit droppables and tiles draggables (needs a surrounding DndContext). */
  dnd?: boolean;
  /** A tile click replays that opening (tiles still in the catalogue only). */
  onReplay?: (themeId: string) => void;
  /** The opening being replayed: its tile gets an ink ring. */
  replayId?: string | null;
};

export function Board({
  tiers,
  placements,
  byId,
  onLabel,
  labelVerb,
  editor,
  hole,
  hiddenId,
  freshId,
  dnd = false,
  onReplay,
  replayId,
}: Props) {
  return (
    <div className={styles.board}>
      {tiers.map((tier, i) => (
        <TierRow
          key={tier.id}
          tier={tier}
          placements={placements.filter((p) => p.tier === tier.id)}
          byId={byId}
          onLabel={onLabel}
          labelVerb={labelVerb}
          editor={editor?.(tier, i)}
          holeIndex={hole?.tier === tier.id ? hole.index : null}
          hiddenId={hiddenId}
          freshId={freshId}
          dnd={dnd}
          onReplay={onReplay}
          replayId={replayId}
        />
      ))}
    </div>
  );
}
