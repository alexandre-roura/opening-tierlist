import { type ReactNode, useMemo, useRef } from "react";
import type { Theme } from "../catalog/types";
import type { Placement } from "../db/db";
import { type Tier, type TierDef, tierShortcuts } from "../domain/tiers";
import { useGlide } from "../ui/useGlide";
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
  /** The menu of a tile. */
  onMenu?: (themeId: string, x: number, y: number) => void;
  /** The opening being replayed: its tile gets an ink ring. */
  replayId?: string | null;
  /** The openings marked « à revoir »: an ink corner on their tiles. */
  flagged?: ReadonlySet<string>;
  /** The tier the notes of the opening on screen point to: its letter is marked. */
  suggestedId?: Tier | null;
  /** That tier's letter pulses once; a new `n` restarts it. */
  pulse?: { tier: Tier; n: number } | null;
};

const NONE: Placement[] = [];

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
  onMenu,
  replayId,
  flagged,
  suggestedId = null,
  pulse = null,
}: Props) {
  // Grouped once per placements change: a drag only re-renders the rows whose hole or hidden tile changed.
  const byTier = useMemo(() => {
    const m = new Map<Tier, Placement[]>();
    for (const p of placements) {
      const row = m.get(p.tier);
      if (row) row.push(p);
      else m.set(p.tier, [p]);
    }
    return m;
  }, [placements]);
  const hiddenTier = hiddenId == null ? null : placements.find((p) => p.themeId === hiddenId)?.tier;
  // A deleted tier folds away, a moved one glides.
  const board = useRef<HTMLDivElement>(null);
  const when = tiers.map((t) => t.id).join(",");
  useGlide(board, [when, placements, hole, editor], { by: "data-tier", fold: "top", when });
  return (
    <div ref={board} className={styles.board} data-board>
      {tiers.map((tier, i) => (
        <TierRow
          key={tier.id}
          tier={tier}
          placements={byTier.get(tier.id) ?? NONE}
          byId={byId}
          onLabel={onLabel}
          labelVerb={labelVerb}
          editor={editor?.(tier, i)}
          shortcuts={onLabel ? tierShortcuts(tiers, i) : undefined}
          holeIndex={hole?.tier === tier.id ? hole.index : null}
          hiddenId={hiddenTier === tier.id ? hiddenId : null}
          freshId={freshId}
          dnd={dnd}
          onReplay={onReplay}
          onMenu={onMenu}
          replayId={replayId}
          flagged={flagged}
          suggested={tier.id === suggestedId}
          pulse={pulse?.tier === tier.id ? pulse.n : null}
        />
      ))}
    </div>
  );
}
