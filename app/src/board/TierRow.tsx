import { useDroppable } from "@dnd-kit/core";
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
  hiddenId?: string | null;
  freshId?: string | null;
  dnd?: boolean;
};

export function TierRow({
  tier,
  count,
  placements,
  byId,
  onLabel,
  holeIndex,
  hiddenId,
  freshId,
  dnd,
}: Props) {
  const { setNodeRef, isOver } = useDroppable({ id: tier, disabled: !dnd });
  const tile = (p: Placement) => (
    <Tile
      key={p.themeId}
      placement={p}
      theme={byId.get(p.themeId)}
      fresh={p.themeId === freshId}
      draggable={dnd}
      hidden={p.themeId === hiddenId}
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
  const inner = (
    <>
      <span className={styles.letter}>{tier}</span>
      <small className={styles.count}>{count}</small>
    </>
  );
  return (
    <div
      ref={dnd ? setNodeRef : undefined}
      className={isOver ? `${styles.row} ${styles.over}` : styles.row}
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
