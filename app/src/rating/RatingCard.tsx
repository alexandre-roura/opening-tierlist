import buttons from "../ui/buttons.module.css";
import { Radar } from "./Radar";
import styles from "./RatingCard.module.css";
import type { LayoutProps } from "./RatingPanel";
import { ScoreRows } from "./ScoreRows";
import { useNotesDialog } from "./useNotesDialog";
import { Verdict } from "./Verdict";

/**
 * Desktop: a card in the middle of the window, the radar on the left, the five rows on the right. Not modal: the
 * video keeps playing and the board around it stays usable.
 */
export function RatingCard({ id, rating, onClose, opener }: LayoutProps) {
  const { avg, tier, revealed, reveals } = rating;
  const dialog = useNotesDialog({
    ready: rating.loaded,
    onClose,
    opener,
    closeOutside: true,
    view: `${revealed} ${avg === null}`,
  });
  return (
    <div {...dialog} id={id} className={styles.card}>
      <div className={styles.body}>
        <Radar scores={rating.scores} draw={reveals} className={styles.radar} />
        <div className={styles.rows}>
          <ScoreRows
            rating={rating}
            rowClass={styles.row}
            nameClass={styles.name}
            scaleClass={styles.scale}
          />
        </div>
      </div>
      <div className={styles.foot}>
        <output className={styles.result}>
          {revealed && avg !== null && <Verdict key={reveals} avg={avg} tier={tier} animate={reveals > 0} />}
        </output>
        {revealed ? (
          tier && (
            <button
              type="button"
              className={`${buttons.tool} ${styles.rank}`}
              data-rise={reveals > 0 || undefined}
              onClick={rating.rank}
            >
              <span>{`Classer en ${tier.label}`}</span>
            </button>
          )
        ) : (
          <button type="button" className={buttons.tool} disabled={avg === null} onClick={rating.reveal}>
            Afficher la note
          </button>
        )}
        <span className={styles.space} />
        {avg !== null && (
          <button type="button" className={buttons.tool} onClick={rating.clear}>
            Effacer
          </button>
        )}
        <button type="button" className={styles.close} aria-label="Fermer" onClick={onClose}>
          <svg viewBox="0 0 14 14" aria-hidden="true">
            <path d="M2 2l10 10M12 2L2 12" />
          </svg>
        </button>
      </div>
    </div>
  );
}
