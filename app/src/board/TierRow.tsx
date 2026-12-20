import { useDroppable } from "@dnd-kit/core";
import { memo, type ReactNode, useRef } from "react";
import type { Theme } from "../catalog/types";
import type { Placement } from "../db/db";
import { graphemeCount, type Tier, type TierDef } from "../domain/tiers";
import { useGlide } from "../ui/useGlide";
import styles from "./Board.module.css";
import { Tile } from "./Tile";

export type LabelVerb = "Classer" | "Déplacer";

type Props = {
  tier: TierDef;
  placements: Placement[];
  byId: Map<string, Theme>;
  onLabel?: (tier: Tier) => void;
  labelVerb?: LabelVerb;
  /** The letter's aria-keyshortcuts (« 1 S »). */
  shortcuts?: string;
  /** Edit mode: shown in place of the tier cell. */
  editor?: ReactNode;
  holeIndex?: number | null;
  hiddenId?: string | null;
  freshId?: string | null;
  dnd?: boolean;
  onReplay?: (themeId: string) => void;
  /** The menu of a tile. */
  onMenu?: (themeId: string, x: number, y: number) => void;
  replayId?: string | null;
  /** The openings marked « à revoir ». */
  flagged?: ReadonlySet<string>;
  /** The notes point to this tier: its letter gets a tier-ink ring. */
  suggested?: boolean;
  /** The letter pulses (a note just revealed points here); the parity of `n` restarts the animation. */
  pulse?: number | null;
};

/** Memoised: during a drag only the rows whose hole or hidden tile changed re-render. */
export const TierRow = memo(function TierRow({
  tier,
  placements,
  byId,
  onLabel,
  labelVerb = "Classer",
  shortcuts,
  editor,
  holeIndex,
  hiddenId,
  freshId,
  dnd,
  onReplay,
  onMenu,
  replayId,
  flagged,
  suggested = false,
  pulse = null,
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
      onMenu={onMenu}
      replaying={p.themeId === replayId}
      flagged={flagged?.has(p.themeId)}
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
  // The others make room for the hole, and close up behind a tile that goes.
  const tiles = useRef<HTMLDivElement>(null);
  useGlide(tiles, [placements, holeIndex, hiddenId, editing], { by: "data-theme-id", fold: "left" });
  // Up to two characters keep the big tier letter; longer labels drop to 1rem and wrap in the column.
  const pulsing = pulse == null ? undefined : pulse % 2 === 1 ? "odd" : "even";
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
          aria-label={`${labelVerb} en ${tier.label}${suggested ? " (suggéré)" : ""}`}
          aria-keyshortcuts={shortcuts}
          data-suggested={suggested || undefined}
          data-pulse={pulsing}
          onClick={() => onLabel(tier.id)}
        >
          {tier.label}
        </button>
      ) : (
        <div className={labelClass} data-suggested={suggested || undefined} data-pulse={pulsing}>
          {tier.label}
        </div>
      )}
      <div ref={tiles} className={styles.tiles} data-tiles>
        {children}
      </div>
    </div>
  );
});
