import { type CSSProperties, useState } from "react";
import type { Theme } from "../catalog/types";
import type { Tier, TierDef } from "../domain/tiers";
import type { Mode, Range } from "../player/clip";
import { volumeAdjustable } from "../player/media";
import { FlagButton } from "./FlagButton";
import styles from "./FullscreenControls.module.css";
import { SeekBar } from "./SeekBar";

const VERSIONS = [
  ["intro", "Intro"],
  ["clip", "Extrait"],
  ["full", "Complet"],
] as const;

type Props = {
  theme: Theme;
  /** Effacés (`useScreenTaps` : délai sans geste pendant la lecture). */
  idle: boolean;
  /** Ils viennent d'apparaître au doigt : visibles mais pas encore actifs. */
  waking?: boolean;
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
  /** Pendant une revue : « Passer » enchaîne, et « Retour » a son propre bouton. */
  onBack?: () => void;
  /** Le tier où garder l'opening réécouté : sa case est cerclée. */
  keepTier?: Tier;
  onExit: () => void;
  tiers?: readonly TierDef[];
  onRank?: (tier: Tier) => void;
};

/**
 * Contrôles du lecteur en plein écran, par-dessus la vidéo : titre, barre et temps, lecture, versions, volume,
 * passer et classer dans un tier. Ils s'effacent après un moment sans geste et reviennent au moindre geste.
 */
export function FullscreenControls(p: Props) {
  const [volume, setVolume] = useState(p.volume);
  // iOS: the volume is read-only (hardware buttons), a slider would do nothing.
  const [canVolume] = useState(volumeAdjustable);

  const skipLabel = p.skipLabel ?? "Passer";

  const changeVolume = (v: number) => {
    setVolume(v);
    p.onVolume(v);
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: stops clicks on the controls from toggling playback
    // biome-ignore lint/a11y/useKeyWithClickEvents: same
    <div
      className={styles.overlay}
      data-idle={p.idle || undefined}
      data-waking={p.waking || undefined}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <div className={styles.top} data-controls>
        <p className={styles.title}>{p.theme.song.title}</p>
        <p className={styles.anime}>{p.theme.anime.titleFr ?? p.theme.anime.title}</p>
      </div>
      <div className={styles.bottom} data-controls data-no-drag>
        <SeekBar range={p.range} time={p.time} onSeek={p.onSeek} />
        <div className={styles.row}>
          <button
            type="button"
            className={styles.icon}
            aria-label={p.playing ? "Pause" : "Lecture"}
            onClick={p.onToggle}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {p.playing ? <path d="M8 5h3v14H8zM13 5h3v14h-3z" /> : <path d="M8 5v14l11-7z" />}
            </svg>
          </button>
          <button type="button" className={styles.icon} aria-label={skipLabel} onClick={p.onSkip}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {skipLabel === "Passer" ? (
                <path d="M6 5v14l9-7zM16 5h2.5v14H16z" />
              ) : (
                <path d="M19 12H6M11 6l-6 6 6 6" className={styles.stroke} />
              )}
            </svg>
          </button>
          {p.onBack && (
            <button type="button" className={styles.icon} aria-label="Retour" onClick={p.onBack}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M19 12H6M11 6l-6 6 6 6" className={styles.stroke} />
              </svg>
            </button>
          )}
          <FlagButton themeId={p.theme.id} className={`${styles.icon} ${styles.flag}`} />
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
                  aria-label={`${t.id === p.keepTier ? "Garder" : "Classer"} en ${t.label}`}
                  data-keep={t.id === p.keepTier || undefined}
                  onClick={() => p.onRank?.(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            className={`${styles.icon} ${styles.exit}`}
            aria-label="Quitter le plein écran"
            onClick={p.onExit}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" className={styles.stroke} />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
