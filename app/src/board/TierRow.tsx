import { useDroppable } from "@dnd-kit/core";
import type { ReactNode } from "react";
import type { Theme } from "../catalog/types";
import type { Placement } from "../db/db";
import { graphemeCount, type Tier, type TierDef } from "../domain/tiers";
import styles from "./Board.module.css";
import { Tile } from "./Tile";

export type LabelVerb = "Classer" | "Déplacer";

type Props = {
  tier: TierDef;
  placements: Placement[];
  byId: Map<string, Theme>;
  onLabel?: (tier: Tier) => void;
  labelVerb?: LabelVerb;
  /** Edit mode: shown in place of the tier cell. */
  editor?: ReactNode;
  holeIndex?: number | null;
  hiddenId?: string | null;
  freshId?: string | null;
  dnd?: boolean;
  onReplay?: (themeId: string) => void;
  replayId?: string | null;
};

export function TierRow({
  tier,
  placements,
  byId,
  onLabel,
  labelVerb = "Classer",
  editor,
  holeIndex,
  hiddenId,
  freshId,
  dnd,
  onReplay,
  replayId,
}: Props) {
  const { setNodeRef, isOver } = useDroppable({ id: tier.id, disabled: !dnd });
  const tile = (p: Placement) => (
    <Tile
      key={p.themeId}
      placement={p}
      theme={byId.get(p.themeId)}
      fresh={p.themeId === freshId}
      draggable={dnd}
      hidden={p.themeId === hiddenId}
      onReplay={onReplay}
      replaying={p.themeId === replayId}
    />
  );
  // The dragged tile stays mounted (hidden) so dnd-kit keeps its node; the hole is indexed among the others.
  const children = placements.filter((p) => p.themeId !== hiddenId).map(tile);
  if (holeIndex != null) {
    children.splice(
      Math.max(0, Math.min(holeIndex, children.length)),
      0,
      <div key="__hole" data-hole className={styles.hole} />,
    );
  }
  const hidden = placements.find((p) => p.themeId === hiddenId);
  if (hidden) children.push(tile(hidden));
  const editing = editor !== undefined;
  // Up to two characters keep the big tier letter; longer labels drop to 1rem and wrap in the column.
  const labelClass = graphemeCount(tier.label) > 2 ? `${styles.label} ${styles.long}` : styles.label;
  return (
    <div
      ref={dnd ? setNodeRef : undefined}
      className={[styles.row, isOver && styles.over, editing && styles.editing].filter(Boolean).join(" ")}
      data-tier={tier.id}
      data-editing={editing || undefined}
      style={{ "--c": `var(--tier-${tier.color})` } as React.CSSProperties}
    >
      {editing ? (
        <div className={styles.editor}>{editor}</div>
      ) : onLabel ? (
        <button
          type="button"
          className={labelClass}
          aria-label={`${labelVerb} en ${tier.label}`}
          onClick={() => onLabel(tier.id)}
        >
          {tier.label}
        </button>
      ) : (
        <div className={labelClass}>{tier.label}</div>
      )}
      <div className={styles.tiles} data-tiles>
        {children}
      </div>
    </div>
  );
}
