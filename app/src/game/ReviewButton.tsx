import buttons from "../ui/buttons.module.css";
import styles from "./ReviewButton.module.css";

type Props = { onClick: () => void; label?: string };

/** Replays the openings marked « à revoir » one after the other. */
export function ReviewButton({ onClick, label }: Props) {
  return (
    <button
      type="button"
      className={`${buttons.tool} ${styles.review}`}
      // « À revoir » alone is the flag's name, on the player.
      aria-label={label ?? "Réécouter les openings à revoir"}
      onClick={onClick}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 4v6h6M4.6 10A8 8 0 1 1 4 13" />
      </svg>
      {label ?? "À revoir"}
    </button>
  );
}
