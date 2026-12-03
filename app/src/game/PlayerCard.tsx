import { type Ref, useImperativeHandle, useRef } from "react";
import type { Theme } from "../catalog/types";
import { useUi } from "../state/ui";
import styles from "./PlayerCard.module.css";
import { SeekBar } from "./SeekBar";
import { usePlayer } from "./usePlayer";

/** What the page drives from the keyboard: Space and F. */
export type PlayerControls = { toggle(): void; switchMode(): void };

type Props = {
  theme: Theme;
  onSkip: () => void;
  clipLen?: number;
  /** Floating mode: only the video, the title, Lecture and Passer. The <video> element stays the same. */
  floating?: boolean;
  controls?: Ref<PlayerControls>;
};

export function PlayerCard({ theme, onSkip, clipLen = 25, floating = false, controls }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const player = usePlayer(videoRef, theme, clipLen);
  const mode = useUi((s) => s.mode);
  const playing = useUi((s) => s.playing);
  const videoError = useUi((s) => s.videoError);
  const clip = mode === "clip";

  const { toggle, setMode } = player;
  useImperativeHandle(
    controls,
    () => ({ toggle, switchMode: () => setMode(useUi.getState().mode === "clip" ? "full" : "clip") }),
    [toggle, setMode],
  );

  // Children keep their positions in both modes (conditional slots, never a different wrapper): the same
  // <video> stays mounted, so nothing reloads or restarts.
  return (
    <article className={floating ? `${styles.card} ${styles.floating}` : styles.card} data-drag-handle>
      <div>
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: keyboard users have the Lecture/Pause button */}
        {/* biome-ignore lint/a11y/noStaticElementInteractions: same */}
        <div className={styles.screen} onClick={toggle}>
          {/* biome-ignore lint/a11y/useMediaCaption: anime openings, no captions */}
          <video ref={videoRef} className={styles.video} playsInline preload="auto" hidden={videoError} />
          {videoError && <p className={styles.unavailable}>Vidéo indisponible</p>}
        </div>
        {!floating && <SeekBar range={player.range} time={player.time} onSeek={player.seekFrac} />}
      </div>
      <div>
        <h1 className={styles.title}>{theme.song.title}</h1>
        {!floating && <p className={styles.artist}>{theme.song.artists.join(", ")}</p>}
        {!floating && (
          <dl className={styles.meta}>
            <dt>Anime</dt>
            <dd>{theme.anime.titleFr ?? theme.anime.title}</dd>
            <dt>Année</dt>
            <dd>{theme.year}</dd>
            <dt>Séquence</dt>
            <dd>{`${theme.kind} ${theme.sequence}`}</dd>
          </dl>
        )}
        <div className={styles.tools}>
          <button type="button" onClick={toggle}>
            {playing ? "Pause" : "Lecture"}
          </button>
          {!floating && (
            <button type="button" onClick={() => setMode(clip ? "full" : "clip")}>
              {clip ? "Extrait" : "Complet"}
            </button>
          )}
          <button type="button" onClick={onSkip}>
            Passer
          </button>
        </div>
      </div>
    </article>
  );
}
