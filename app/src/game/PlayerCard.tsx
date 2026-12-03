import { useRef } from "react";
import type { Theme } from "../catalog/types";
import { useUi } from "../state/ui";
import styles from "./PlayerCard.module.css";
import { SeekBar } from "./SeekBar";
import { usePlayer } from "./usePlayer";

type Props = { theme: Theme; onSkip: () => void; clipLen?: number };

export function PlayerCard({ theme, onSkip, clipLen = 25 }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const player = usePlayer(videoRef, theme, clipLen);
  const mode = useUi((s) => s.mode);
  const playing = useUi((s) => s.playing);
  const videoError = useUi((s) => s.videoError);
  const clip = mode === "clip";

  return (
    <article className={styles.card} data-drag-handle>
      <div>
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: keyboard users have the Lecture/Pause button */}
        {/* biome-ignore lint/a11y/noStaticElementInteractions: same */}
        <div className={styles.screen} onClick={player.toggle}>
          {/* biome-ignore lint/a11y/useMediaCaption: anime openings, no captions */}
          <video ref={videoRef} className={styles.video} playsInline preload="auto" hidden={videoError} />
          {videoError && <p className={styles.unavailable}>Vidéo indisponible</p>}
        </div>
        <SeekBar range={player.range} time={player.time} onSeek={player.seekFrac} />
      </div>
      <div className={styles.side}>
        <h1 className={styles.title}>{theme.song.title}</h1>
        <p className={styles.artist}>{theme.song.artists.join(", ")}</p>
        <dl className={styles.meta}>
          <dt>Anime</dt>
          <dd>{theme.anime.titleFr ?? theme.anime.title}</dd>
          <dt>Année</dt>
          <dd>{theme.year}</dd>
          <dt>Séquence</dt>
          <dd>{`${theme.kind} ${theme.sequence}`}</dd>
        </dl>
        <div className={styles.tools}>
          <button type="button" onClick={player.toggle}>
            {playing ? "Pause" : "Lecture"}
          </button>
          <button type="button" aria-pressed="true" onClick={() => player.setMode(clip ? "full" : "clip")}>
            {clip ? "Extrait" : "Complet"}
          </button>
          <button type="button" onClick={onSkip}>
            Passer
          </button>
        </div>
      </div>
    </article>
  );
}
