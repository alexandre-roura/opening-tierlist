import { useDraggable } from "@dnd-kit/core";
import type { Theme } from "../catalog/types";
import type { Placement } from "../db/db";
import styles from "./Board.module.css";

type Props = { placement: Placement; theme?: Theme; fresh?: boolean; draggable?: boolean; hidden?: boolean };

export function Tile({ placement, theme, fresh, draggable = false, hidden = false }: Props) {
  const { snapshot } = placement;
  const song = theme?.song.title ?? snapshot.song;
  const anime = theme ? (theme.anime.titleFr ?? theme.anime.title) : snapshot.anime;
  const label = `${song} — ${anime}${theme ? "" : " (retiré du catalogue)"}`;
  const thumb = theme?.thumb ?? snapshot.thumb;
  const { attributes, listeners, setNodeRef } = useDraggable({
    id: placement.themeId,
    data: { kind: "tile", thumb },
    disabled: !draggable,
    attributes: { role: "button", roleDescription: "case déplaçable" },
  });
  return (
    // biome-ignore lint/a11y/useAriaPropsSupportedByRole: role is img or button (dynamic), both take a label
    <div
      ref={draggable ? setNodeRef : undefined}
      {...(draggable ? { ...attributes, ...listeners } : {})}
      role={draggable ? "button" : "img"}
      aria-label={label}
      data-theme-id={placement.themeId}
      hidden={hidden}
      className={fresh ? `${styles.tile} ${styles.fresh}` : styles.tile}
    >
      <img src={thumb} alt="" loading="lazy" draggable={false} />
      <span>{song}</span>
    </div>
  );
}
