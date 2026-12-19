import { useLayoutEffect, useRef, useState } from "react";
import { Linger, play, useLeave } from "./motion";
import { Radar } from "./Radar";
import styles from "./RatingFullscreen.module.css";
import type { LayoutProps } from "./RatingPanel";
import { ScoreRows } from "./ScoreRows";
import { useNotesDialog } from "./useNotesDialog";
import { Verdict } from "./Verdict";

/**
 * Fullscreen: a frosted panel at the right of the video, as tall as its content. The radar never moves nor resizes;
 * once the note is revealed, it takes the place of the rows and the panel closes up on it (« Modifier » brings them
 * back). Presses on the video keep their meaning
 * (pause…): they do not close it.
 */
export function RatingFullscreen({ id, rating, onClose, opener, leaving, onGone }: LayoutProps) {
  const { avg, tier, revealed, reveals } = rating;
  const [editing, setEditing] = useState(false);
  // « Afficher la note » after « Modifier » plays the reveal again.
  const [again, setAgain] = useState(0);
  const shown = revealed && !editing && avg !== null;
  const draw = reveals + again;
  const dialog = useNotesDialog({
    ready: rating.loaded,
    leaving,
    onClose,
    opener,
    closeOutside: false,
    view: shown,
  });
  useLeave(dialog.ref, leaving, onGone, { transform: "translateX(20px)" });
  const height = useRef(0);
  // From the rows to the note and back, the panel glides to its new height (this small panel alone is laid out).
  // biome-ignore lint/correctness/useExhaustiveDependencies: whenever the height may have changed
  useLayoutEffect(() => {
    const el = dialog.ref.current;
    const to = el?.offsetHeight ?? 0;
    const from = height.current;
    height.current = to;
    if (!el || !from || from === to) return;
    let moving = true;
    const rest = () => {
      moving = false;
      delete el.dataset.moving;
    };
    el.dataset.moving = "";
    const stop = play(el, [{ height: `${from}px` }, { height: `${to}px` }], {
      ms: 380,
      // the last score shows first
      delay: shown ? 200 : 0,
      onDone: rest,
    });
    return () => {
      // Turned back on the way: from the height it has now.
      if (moving) height.current = el.offsetHeight;
      rest();
      stop();
    };
  }, [rating.loaded, shown]);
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
      <div className={styles.middle} data-away={shown || undefined}>
        <div
          className={styles.rows}
          data-away={shown || undefined}
          aria-hidden={shown || undefined}
          inert={shown}
        >
          <ScoreRows
            rating={rating}
            rowClass={styles.row}
            nameClass={styles.name}
            scaleClass={styles.scale}
          />
        </div>
        <output className={styles.result}>
          <Linger show={shown}>
            {avg !== null && <Verdict key={draw} avg={avg} tier={tier} animate={draw > 0} />}
          </Linger>
        </output>
      </div>
      <div className={styles.foot}>
        <Linger show={shown} className={styles.actions}>
          {tier && (
            <button
              type="button"
              className={styles.rank}
              data-rise={draw > 0 || undefined}
              onClick={rating.rank}
            >
              {`Classer en ${tier.label}`}
            </button>
          )}
          <button
            type="button"
            className={styles.button}
            data-rise={draw > 0 || undefined}
            onClick={() => setEditing(true)}
          >
            Modifier
          </button>
        </Linger>
        <Linger show={!shown} className={styles.ask}>
          <button type="button" className={styles.button} disabled={avg === null} onClick={show}>
            Afficher la note
          </button>
        </Linger>
      </div>
    </div>
  );
}
