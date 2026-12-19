import { useDraggable } from "@dnd-kit/core";
import { memo } from "react";
import type { Theme } from "../catalog/types";
import type { Placement } from "../db/db";
import styles from "./Board.module.css";

type Props = {
  placement: Placement;
  theme?: Theme;
  fresh?: boolean;
  draggable?: boolean;
  hidden?: boolean;
  /** A click replays the opening; a tile removed from the catalogue has no video, so it is not replayable. */
  onReplay?: (themeId: string) => void;
  /** The opening being replayed: ink ring. */
  replaying?: boolean;
  /** Marked « à revoir »: ink corner. */
  flagged?: boolean;
};

/** Memoised (stable `onReplay` from the board): a drag re-renders only the tiles whose props changed. */
export const Tile = memo(function Tile({
  placement,
  theme,
  fresh,
  draggable = false,
  hidden = false,
  onReplay,
  replaying = false,
  flagged = false,
}: Props) {
  const { snapshot } = placement;
  const song = theme?.song.title ?? snapshot.song;
  const anime = theme ? (theme.anime.titleFr ?? theme.anime.title) : snapshot.anime;
  const label = `${song} — ${anime}${theme ? "" : " (retiré du catalogue)"}${flagged ? " (à revoir)" : ""}`;
  const thumb = theme?.thumb ?? snapshot.thumb;
  const { attributes, listeners, setNodeRef } = useDraggable({
    id: placement.themeId,
    data: { kind: "tile", thumb },
    disabled: !draggable,
    attributes: { role: "button", roleDescription: "case déplaçable" },
  });
  const replayable = theme !== undefined && onReplay !== undefined;
  return (
    // biome-ignore lint/a11y/useAriaPropsSupportedByRole: role is img or button (dynamic), both take a label
    // biome-ignore lint/a11y/useKeyWithClickEvents: R replays the focused tile (useShortcuts)
    // biome-ignore lint/a11y/noStaticElementInteractions: role is button whenever the tile is on the game board
    <div
      ref={draggable ? setNodeRef : undefined}
      {...(draggable ? { ...attributes, ...listeners } : {})}
      role={draggable ? "button" : "img"}
      aria-label={label}
      data-theme-id={placement.themeId}
      data-replayable={replayable || undefined}
      data-replaying={replaying || undefined}
      data-flagged={flagged || undefined}
      aria-keyshortcuts={replayable ? "R" : undefined}
      onClick={replayable ? () => onReplay(placement.themeId) : undefined}
      hidden={hidden}
      className={fresh ? `${styles.tile} ${styles.fresh}` : styles.tile}
    >
      <img src={thumb} alt="" loading="lazy" draggable={false} />
      <span>{song}</span>
    </div>
  );
});
