import { type CSSProperties, useEffect, useState } from "react";
import type { Theme } from "../catalog/types";
import type { Tier, TierDef } from "../domain/tiers";
import type { Mode, Range } from "../player/clip";
import { volumeAdjustable } from "../player/media";
import styles from "./FullscreenControls.module.css";
import { SeekBar } from "./SeekBar";

const VERSIONS = [
  ["intro", "Intro"],
  ["clip", "Extrait"],
  ["full", "Complet"],
] as const;

/** Délai sans mouvement avant que les contrôles s'effacent. */
export const IDLE_MS = 2500;

type Props = {
  theme: Theme;
  /** Volume de départ, de 0 à 1. */
  volume: number;
  onVolume: (v: number) => void;
  playing: boolean;
  mode: Mode;
  range: Range;
  time: number;
  onSeek: (frac: number) => void;
  onToggle: () => void;
  onMode: (m: Mode) => void;
  onSkip: () => void;
  /** « Passer », ou « Retour » pendant une réécoute. */
  skipLabel?: string;
  onExit: () => void;
  tiers?: readonly TierDef[];
  onRank?: (tier: Tier) => void;
};

/**
 * Contrôles du lecteur en plein écran, par-dessus la vidéo : titre, barre et temps, lecture, versions, volume,
 * passer et classer dans un tier. Ils s'effacent après un moment sans mouvement et reviennent au moindre geste.
 */
export function FullscreenControls(p: Props) {
  const [idle, setIdle] = useState(false);
  const [volume, setVolume] = useState(p.volume);
  // iOS: the volume is read-only (hardware buttons), a slider would do nothing.
  const [canVolume] = useState(volumeAdjustable);

  useEffect(() => {
    let timer = setTimeout(() => setIdle(true), IDLE_MS);
    const wake = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = setTimeout(() => setIdle(true), IDLE_MS);
    };
    addEventListener("pointermove", wake);
    addEventListener("pointerdown", wake);
    addEventListener("keydown", wake);
    return () => {
      clearTimeout(timer);
      removeEventListener("pointermove", wake);
      removeEventListener("pointerdown", wake);
      removeEventListener("keydown", wake);
    };
  }, []);

  const changeVolume = (v: number) => {
    setVolume(v);
    p.onVolume(v);
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: stops clicks on the controls from toggling playback
    // biome-ignore lint/a11y/useKeyWithClickEvents: same
    <div
      className={styles.overlay}
      data-idle={idle || undefined}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <div className={styles.top}>
        <p className={styles.title}>{p.theme.song.title}</p>
        <p className={styles.anime}>{p.theme.anime.titleFr ?? p.theme.anime.title}</p>
      </div>
      <div className={styles.bottom} data-no-drag>
        <SeekBar range={p.range} time={p.time} onSeek={p.onSeek} />
        <div className={styles.row}>
          <button type="button" onClick={p.onToggle}>
            {p.playing ? "Pause" : "Lecture"}
          </button>
          <button type="button" onClick={p.onSkip}>
            {p.skipLabel ?? "Passer"}
          </button>
          {/* biome-ignore lint/a11y/useSemanticElements: a <fieldset> would bring its own box and legend */}
          <div className={styles.group} role="group" aria-label="Version">
            {VERSIONS.map(([m, label]) => (
              <button key={m} type="button" aria-pressed={p.mode === m} onClick={() => p.onMode(m)}>
                {label}
              </button>
            ))}
          </div>
          {canVolume && (
            <input
              className={styles.volume}
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={volume}
              aria-label="Volume"
              onChange={(e) => changeVolume(Number(e.currentTarget.value))}
            />
          )}
          {p.tiers && p.onRank && (
            // biome-ignore lint/a11y/useSemanticElements: same as Version
            <div className={styles.tiers} role="group" aria-label="Classer">
              {p.tiers.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={styles.tier}
                  style={{ "--c": `var(--tier-${t.color})` } as CSSProperties}
                  aria-label={`Classer en ${t.label}`}
                  onClick={() => p.onRank?.(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}
          <button type="button" className={styles.exit} onClick={p.onExit}>
            Quitter le plein écran
          </button>
        </div>
      </div>
    </div>
  );
}
