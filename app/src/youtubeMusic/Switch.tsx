import styles from "./YouTubeMusicPage.module.css";

/** Interrupteur : un bouton role="switch", libellé par la ligne. */
export function Switch({ label, on, onChange }: { label: string; on: boolean; onChange(on: boolean): void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className={styles.switch}
      onClick={() => onChange(!on)}
    />
  );
}
