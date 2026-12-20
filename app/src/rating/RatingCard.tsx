import buttons from "../ui/buttons.module.css";
import { Linger, useLeave } from "./motion";
import { Radar } from "./Radar";
import styles from "./RatingCard.module.css";
import type { LayoutProps } from "./RatingPanel";
import { ScoreRows } from "./ScoreRows";
import { useMovable } from "./useMovable";
import { useNotesDialog } from "./useNotesDialog";
import { Verdict } from "./Verdict";

/**
 * Desktop: a card in the middle of the window, the radar on the left, the five rows on the right. Not modal: the
 * video keeps playing and the board around it stays usable. It moves by hand.
 */
export function RatingCard({ id, title, rating, onClose, opener, leaving, onGone }: LayoutProps) {
  const { avg, tier, revealed, reveals } = rating;
  const dialog = useNotesDialog({
    ready: rating.loaded,
    leaving,
    onClose,
    opener,
    title,
    closeOutside: true,
    view: `${revealed} ${avg === null}`,
  });
  useLeave(dialog.ref, leaving, onGone, { transform: "translateY(6px) scale(0.98)" });
  const movable = useMovable(dialog.ref);
  return (
    <div {...dialog} {...movable} id={id} className={styles.card}>
      {title && <p className={styles.title}>{title}</p>}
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
        {/* « Afficher la note » and the note share the same place: one fades out under the other. */}
        <div className={styles.note}>
          <Linger show={!revealed} className={styles.ask}>
            <button type="button" className={buttons.tool} disabled={avg === null} onClick={rating.reveal}>
              Afficher la note
            </button>
          </Linger>
          <output className={styles.result}>
            <Linger show={revealed && avg !== null}>
              {avg !== null && <Verdict key={reveals} avg={avg} tier={tier} animate={reveals > 0} />}
            </Linger>
          </output>
          <Linger show={revealed && tier !== null} className={styles.rankCell}>
            <button
              type="button"
              className={`${buttons.tool} ${styles.rank}`}
              data-rise={reveals > 0 || undefined}
              onClick={rating.rank}
            >
              <span>{`Classer en ${tier?.label}`}</span>
            </button>
          </Linger>
        </div>
        <Linger show={avg !== null} className={styles.clear}>
          <button type="button" className={buttons.tool} onClick={rating.clear}>
            Effacer
          </button>
        </Linger>
        <button type="button" className={styles.close} aria-label="Fermer" onClick={onClose}>
          <svg viewBox="0 0 14 14" aria-hidden="true">
            <path d="M2 2l10 10M12 2L2 12" />
          </svg>
        </button>
      </div>
    </div>
  );
}
