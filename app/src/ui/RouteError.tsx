import buttons from "./buttons.module.css";
import styles from "./RouteError.module.css";

/** Any error thrown while rendering a page (IndexedDB blocked, a bug): one line and a way out, never a blank screen. */
export function RouteError() {
  return (
    <main className={styles.page}>
      <p className={styles.text}>Une erreur est survenue.</p>
      <button type="button" className={buttons.primary} onClick={() => location.reload()}>
        Recharger
      </button>
    </main>
  );
}
