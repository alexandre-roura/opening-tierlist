import { type CSSProperties, type Ref, useImperativeHandle, useRef } from "react";
import type { Theme } from "../catalog/types";
import type { TierColor } from "../domain/tiers";
import { useUi } from "../state/ui";
import styles from "./PlayerCard.module.css";
import { SeekBar } from "./SeekBar";
import { usePlayer } from "./usePlayer";

/** What the page drives from the keyboard (Space, F and I), and where playback is (to come back to it). */
export type PlayerControls = { toggle(): void; switchMode(): void; selectIntro(): void; position(): number };

/** Replaying an already ranked opening: the tier it sits in, read live (rename, recolour, move). */
export type ReplayInfo = { label: string; color: TierColor };

const VERSIONS = [
  ["intro", "Intro"],
  ["clip", "Extrait"],
  ["full", "Complet"],
] as const;

type Props = {
  theme: Theme;
  onSkip: () => void;
  clipLen?: number;
  /** Floating mode: only the video, the title, Lecture and Passer. The <video> element stays the same. */
  floating?: boolean;
  controls?: Ref<PlayerControls>;
  /** Replay: a banner above the title, and « Retour » (`onBack`) instead of Passer. */
  replay?: ReplayInfo | null;
  onBack?: () => void;
};

export function PlayerCard({
  theme,
  onSkip,
  clipLen = 25,
  floating = false,
  controls,
  replay = null,
  onBack,
}: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const player = usePlayer(videoRef, theme, clipLen);
  const mode = useUi((s) => s.mode);
  const playing = useUi((s) => s.playing);
  const videoError = useUi((s) => s.videoError);

  const { toggle, setMode, position } = player;
  useImperativeHandle(
    controls,
    () => ({
      toggle,
      switchMode: () => setMode(useUi.getState().mode === "clip" ? "full" : "clip"),
      selectIntro: () => setMode("intro"),
      position,
    }),
    [toggle, setMode, position],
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
        {replay && !floating && (
          <p className={styles.banner}>
            <span className={styles.bannerText}>
              Réécoute · classé en{" "}
              <span
                className={styles.pastille}
                style={{ "--c": `var(--tier-${replay.color})` } as CSSProperties}
              >
                {replay.label}
              </span>
            </span>
            <button type="button" onClick={onBack}>
              Retour à la partie
            </button>
          </p>
        )}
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
          <button type="button" onClick={toggle} className={replay && !floating ? styles.wide : undefined}>
            {playing ? "Pause" : "Lecture"}
          </button>
          {/* Replaying: Retour sits in the banner, or here in the floating card (which has no banner). */}
          {!replay ? (
            <button type="button" onClick={onSkip}>
              Passer
            </button>
          ) : floating ? (
            <button type="button" onClick={onBack}>
              Retour
            </button>
          ) : null}
          {!floating && (
            // biome-ignore lint/a11y/useSemanticElements: a <fieldset> would bring its own box and legend
            <div className={styles.versions} role="group" aria-label="Version">
              {VERSIONS.map(([m, label]) => (
                <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}>
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
