import { useState } from "react";
import { Radar } from "./Radar";
import styles from "./RatingFullscreen.module.css";
import type { LayoutProps } from "./RatingPanel";
import { ScoreRows } from "./ScoreRows";
import { useNotesDialog } from "./useNotesDialog";
import { Verdict } from "./Verdict";

/**
 * Fullscreen: a frosted panel at the right of the video. The radar never moves nor resizes; once the note is
 * revealed, it takes the place of the rows (« Modifier » brings them back). Presses on the video keep their meaning
 * (pause…): they do not close it.
 */
export function RatingFullscreen({ id, rating, onClose, opener }: LayoutProps) {
  const { avg, tier, revealed, reveals } = rating;
  const [editing, setEditing] = useState(false);
  // « Afficher la note » after « Modifier » plays the reveal again.
  const [again, setAgain] = useState(0);
  const shown = revealed && !editing && avg !== null;
  const draw = reveals + again;
  const dialog = useNotesDialog({
    ready: rating.loaded,
    onClose,
    opener,
    closeOutside: false,
    view: shown,
  });
  const show = () => {
    if (editing) {
      setEditing(false);
      setAgain((n) => n + 1);
    }
    rating.reveal();
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a dialog; keeps clicks from the screen (pause, fullscreen)
    // biome-ignore lint/a11y/useKeyWithClickEvents: same
    <div
      {...dialog}
      id={id}
      className={styles.panel}
      data-controls=""
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <Radar scores={rating.scores} draw={shown ? draw : 0} className={styles.radar} />
      <div className={styles.middle}>
        <div className={styles.rows} style={shown ? { visibility: "hidden" } : undefined} inert={shown}>
          <ScoreRows
            rating={rating}
            rowClass={styles.row}
            nameClass={styles.name}
            scaleClass={styles.scale}
          />
        </div>
        <output className={styles.result}>
          {shown && <Verdict key={draw} avg={avg} tier={tier} animate={draw > 0} />}
        </output>
      </div>
      {shown ? (
        <div className={styles.actions} data-rise={draw > 0 || undefined}>
          {tier && (
            <button type="button" className={styles.rank} onClick={rating.rank}>
              {`Classer en ${tier.label}`}
            </button>
          )}
          <button type="button" className={styles.button} onClick={() => setEditing(true)}>
            Modifier
          </button>
        </div>
      ) : (
        <button type="button" className={styles.button} disabled={avg === null} onClick={show}>
          Afficher la note
        </button>
      )}
    </div>
  );
}
