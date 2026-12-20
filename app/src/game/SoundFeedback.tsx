import { useCallback, useEffect, useState } from "react";
import styles from "./SoundFeedback.module.css";

/** How long the level stays after the last key: longer than the pause before a held key repeats. */
export const VOLUME_SHOW_MS = 1000;

/** The level shown after a sound key: `stamp` changes at each press and restarts the delay (null: hidden). */
export function useVolumeHint() {
  const [stamp, setStamp] = useState<number | null>(null);
  useEffect(() => {
    if (stamp === null) return;
    const t = setTimeout(() => setStamp(null), VOLUME_SHOW_MS);
    return () => clearTimeout(t);
  }, [stamp]);
  const show = useCallback(() => setStamp((s) => (s ?? 0) + 1), []);
  return { stamp, show };
}

function Speaker({ muted }: { muted: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 9.5v5h4l5 4v-13l-5 4z" />
      {muted ? (
        <path d="M16 9l6 6M22 9l-6 6" />
      ) : (
        <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" />
      )}
    </svg>
  );
}

/** Touches M, ↑ et ↓ : le niveau, en haut de l'écran vidéo, qui s'efface (le pendant de « ±5 s »). */
export function VolumeHint({ volume }: { volume: number }) {
  return (
    <span className={styles.level} data-volume-hint aria-hidden="true">
      <Speaker muted={volume === 0} />
      <span className={styles.value}>{Math.round(volume * 100)} %</span>
    </span>
  );
}

/** Son coupé : toujours visible sur l'écran vidéo, et un clic le rétablit. */
export function MutedButton({ floating, onUnmute }: { floating: boolean; onUnmute: () => void }) {
  return (
    <button
      type="button"
      className={styles.muted}
      data-floating={floating || undefined}
      aria-label="Rétablir le son"
      title="Rétablir le son (M)"
      aria-keyshortcuts="M"
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onUnmute();
      }}
    >
      <span className={styles.disc}>
        <Speaker muted />
      </span>
    </button>
  );
}
