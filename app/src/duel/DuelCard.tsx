import { type Ref, useImperativeHandle, useLayoutEffect, useRef } from "react";
import type { Theme } from "../catalog/types";
import type { Snapshot } from "../db/db";
import type { Mode } from "../player/clip";
import { animate } from "../ui/motion";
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
  /** Not in the next duel: it goes away during that moment. */
  leaves: boolean;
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
  leaves,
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

  // Another opening takes this place: it slides in from its side, as the one before went out.
  const card = useRef<HTMLElement>(null);
  const shown = useRef(theme?.id);
  useLayoutEffect(() => {
    if (shown.current === theme?.id) return;
    shown.current = theme?.id;
    const from = side === "left" ? -1 : 1;
    if (card.current)
      animate(
        card.current,
        [
          { opacity: 0, translate: `${from * 2.5}rem 0.5rem`, rotate: `${from * 2}deg` },
          { opacity: 1, translate: "0 0", rotate: "0deg" },
        ],
        560,
      );
  }, [theme?.id, side]);

  const song = theme?.song.title ?? snapshot?.song ?? "";
  const anime = theme ? (theme.anime.titleFr ?? theme.anime.title) : (snapshot?.anime ?? "");
  return (
    <article
      ref={card}
      className={styles.card}
      data-side={side}
      data-lost={(picked && picked !== side) || undefined}
      data-won={picked === side || undefined}
      data-leaves={leaves || undefined}
    >
      {/* The cover holds the place until the first frame: no black screen on arrival. */}
      <div className={styles.screen} style={theme && { backgroundImage: `url("${theme.thumb}")` }}>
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
      {picked === side && (
        <span className={styles.kept}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </span>
      )}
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
