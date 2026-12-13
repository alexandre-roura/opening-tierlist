import { type CSSProperties, type Ref, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { Theme } from "../catalog/types";
import type { Tier, TierColor, TierDef } from "../domain/tiers";
import type { Mode } from "../player/clip";
import { useUi } from "../state/ui";
import { FullscreenControls } from "./FullscreenControls";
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
  /** The version a new opening starts in. */
  startMode?: Mode;
  /** Floating mode: only the video, the title, Lecture and Passer. The <video> element stays the same. */
  floating?: boolean;
  controls?: Ref<PlayerControls>;
  /** Replay: a banner above the title, and « Retour » (`onBack`) instead of Passer. */
  replay?: ReplayInfo | null;
  onBack?: () => void;
  /** Plein écran : classer sans en sortir. */
  tiers?: readonly TierDef[];
  onRank?: (tier: Tier) => void;
};

export function PlayerCard({
  theme,
  onSkip,
  clipLen = 25,
  startMode = "clip",
  floating = false,
  controls,
  replay = null,
  onBack,
  tiers,
  onRank,
}: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const screenRef = useRef<HTMLDivElement>(null);
  const full = useFullscreen(screenRef, videoRef);
  const youtubeRef = useRef<HTMLDivElement>(null);
  const player = usePlayer(videoRef, theme, clipLen, startMode, youtubeRef);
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
        <div className={styles.screen} ref={screenRef} onClick={toggle} onDoubleClick={full.toggle}>
          {/* biome-ignore lint/a11y/useMediaCaption: anime openings, no captions */}
          <video
            ref={videoRef}
            className={styles.video}
            playsInline
            preload="auto"
            hidden={videoError || player.onYoutube}
          />
          <div ref={youtubeRef} className={styles.youtube} hidden={!player.onYoutube} />
          {videoError && <p className={styles.unavailable}>Vidéo indisponible</p>}
          {full.active && (
            <FullscreenControls
              theme={theme}
              playing={playing}
              mode={mode}
              range={player.range}
              time={player.time}
              volume={videoRef.current?.muted ? 0 : (videoRef.current?.volume ?? 1)}
              onVolume={player.setVolume}
              onSeek={player.seekFrac}
              onToggle={toggle}
              onMode={setMode}
              onSkip={replay ? (onBack ?? onSkip) : onSkip}
              skipLabel={replay ? "Retour" : "Passer"}
              onExit={full.toggle}
              tiers={tiers}
              onRank={onRank}
            />
          )}
          {!floating && !full.active && (
            <button
              type="button"
              className={styles.fullscreen}
              aria-label={full.active ? "Quitter le plein écran" : "Plein écran"}
              onClick={(e) => {
                e.stopPropagation();
                full.toggle();
              }}
              onDoubleClick={(e) => e.stopPropagation()}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                {full.active ? (
                  <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />
                ) : (
                  <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
                )}
              </svg>
            </button>
          )}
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
        {!floating && <p className={styles.anime}>{theme.anime.titleFr ?? theme.anime.title}</p>}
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

type WebkitVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };

/** Plein écran sur l'écran du lecteur ; sur iPhone (pas d'API sur les div), le plein écran natif de la vidéo. */
function useFullscreen(
  screen: Ref<HTMLDivElement> & { current: HTMLDivElement | null },
  video: { current: HTMLVideoElement | null },
) {
  const [active, setActive] = useState(false);
  useEffect(() => {
    const onChange = () =>
      setActive(document.fullscreenElement != null && document.fullscreenElement === screen.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [screen]);
  const toggle = () => {
    const el = screen.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (el.requestFullscreen) {
      el.requestFullscreen().catch(() => {});
    } else {
      (video.current as WebkitVideo | null)?.webkitEnterFullscreen?.();
    }
  };
  return { active, toggle };
}
