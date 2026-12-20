import type { CSSProperties } from "react";
import { useId } from "react";
import styles from "./ThemeButton.module.css";
import { switchTheme, useTheme } from "./theme";

const RAYS = [0, 1, 2, 3, 4, 5, 6, 7];

/** A sun by day, a moon by night, one turning into the other. */
export function ThemeButton() {
  const theme = useTheme();
  const mask = useId();
  return (
    <button
      type="button"
      className={styles.button}
      data-theme-button=""
      aria-label="Thème sombre"
      aria-pressed={theme === "dark"}
      title="Thème sombre"
      onClick={(e) => switchTheme(e.currentTarget)}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <mask id={mask} maskUnits="userSpaceOnUse" x="-6" y="-6" width="36" height="36">
          <rect x="-6" y="-6" width="36" height="36" fill="white" />
          <circle className={styles.shade} cx="16.5" cy="8.5" r="7.2" fill="black" />
        </mask>
        <g className={styles.body}>
          <g mask={`url(#${mask})`}>
            <circle className={styles.disc} cx="12" cy="12" r="8.6" />
          </g>
        </g>
        {RAYS.map((i) => (
          <g key={i} transform={`rotate(${i * 45} 12 12)`}>
            <line
              className={styles.ray}
              style={{ "--i": i } as CSSProperties}
              x1="12"
              y1="3.6"
              x2="12"
              y2="1.9"
            />
          </g>
        ))}
      </svg>
    </button>
  );
}
