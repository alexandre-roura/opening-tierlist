import type { Theme } from "../catalog/types";
import type { Placement } from "../db/db";
import styles from "./Board.module.css";

type Props = { placement: Placement; theme?: Theme; fresh?: boolean };

export function Tile({ placement, theme, fresh }: Props) {
  const { snapshot } = placement;
  const song = theme?.song.title ?? snapshot.song;
  const anime = theme ? (theme.anime.titleFr ?? theme.anime.title) : snapshot.anime;
  const label = `${song} — ${anime}${theme ? "" : " (retiré du catalogue)"}`;
  return (
    <div
      role="img"
      aria-label={label}
      data-theme-id={placement.themeId}
      className={fresh ? `${styles.tile} ${styles.fresh}` : styles.tile}
    >
      <img src={theme?.thumb ?? snapshot.thumb} alt="" loading="lazy" draggable={false} />
      <span>{song}</span>
    </div>
  );
}
