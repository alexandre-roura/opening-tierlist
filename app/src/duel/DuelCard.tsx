import { type Ref, useImperativeHandle, useRef } from "react";
import type { Theme } from "../catalog/types";
import type { Snapshot } from "../db/db";
import type { Mode } from "../player/clip";
import styles from "./DuelView.module.css";
import { useDuelPlayer } from "./useDuelPlayer";

export type Side = "left" | "right";
export type DuelCardControls = { toggle(): void };

type Props = {
  side: Side;
  /** Undefined once removed from the catalogue: `snapshot` still names it, but there is nothing to play. */
  theme: Theme | undefined;
  snapshot: Snapshot | undefined;
  active: boolean;
  /** The choice just made, shown for a moment before the next duel. */
  picked: Side | null;
  clipLen: number;
  startMode: Mode;
  volume: number;
  controls: Ref<DuelCardControls>;
  /** A click on the video of the side that waits. */
  onListen: () => void;
  onChoose: (byPointer: boolean) => void;
};

const ARROWS = { left: "M19 12H5M11 6l-6 6 6 6", right: "M5 12h14M13 6l6 6-6 6" };

function Arrow({ side }: { side: Side }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={ARROWS[side]} />
    </svg>
  );
}

/** One of the two openings: its extract (a click plays it, and pauses the other), its name, « Choisir ». */
export function DuelCard({
  side,
  theme,
  snapshot,
  active,
  picked,
  clipLen,
  startMode,
  volume,
  controls,
  onListen,
  onChoose,
}: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const youtube = useRef<HTMLDivElement>(null);
  const { playing, failed, onYoutube, toggle } = useDuelPlayer(video, youtube, theme, {
    active,
    clipLen,
    startMode,
    volume,
  });
  useImperativeHandle(controls, () => ({ toggle }), [toggle]);

  const song = theme?.song.title ?? snapshot?.song ?? "";
  const anime = theme ? (theme.anime.titleFr ?? theme.anime.title) : (snapshot?.anime ?? "");
  return (
    <article className={styles.card} data-side={side} data-lost={(picked && picked !== side) || undefined}>
      <div className={styles.screen}>
        {/* biome-ignore lint/a11y/useMediaCaption: anime openings, no captions */}
        <video ref={video} className={styles.video} playsInline preload="auto" hidden={failed || onYoutube} />
        <div ref={youtube} className={styles.youtube} hidden={!onYoutube} />
        {failed ? (
          <p className={styles.unavailable}>Vidéo indisponible</p>
        ) : (
          <button
            type="button"
            className={styles.listen}
            aria-label={`${playing ? "Pause" : "Lecture"} : ${song}`}
            onClick={active ? toggle : onListen}
          >
            {!playing && (
              <span className={styles.play}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M8 5v14l11-7z" />
                </svg>
              </span>
            )}
          </button>
        )}
      </div>
      <div className={styles.names}>
        <h3 className={styles.song}>{song}</h3>
        <p className={styles.anime}>{anime}</p>
      </div>
      <button
        type="button"
        className={styles.choose}
        aria-label={`Choisir ${song}`}
        aria-keyshortcuts={side === "left" ? "ArrowLeft" : "ArrowRight"}
        data-picked={picked === side || undefined}
        onClick={(e) => onChoose(e.detail > 0)}
      >
        {side === "left" && <Arrow side={side} />}
        Choisir
        {side === "right" && <Arrow side={side} />}
      </button>
    </article>
  );
}
