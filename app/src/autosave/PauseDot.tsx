import { useAutosave } from "./autosave";
import styles from "./PauseDot.module.css";
import { isPaused } from "./saver";

/** On « Paramètres » in the menu while the saves are paused: the way out is there. */
export function PauseDot() {
  const paused = useAutosave((s) => isPaused(s.status));
  return paused && <span className={styles.dot} role="img" aria-label="(sauvegarde en pause)" />;
}
