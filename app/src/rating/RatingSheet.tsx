import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { MediaFrame } from "../content/MediaFrame";
import { CRITERIA } from "../content/media";
import buttons from "../ui/buttons.module.css";
import { Radar } from "./Radar";
import type { LayoutProps } from "./RatingPanel";
import styles from "./RatingSheet.module.css";
import { ScoreScale } from "./ScoreScale";
import { useNotesDialog } from "./useNotesDialog";
import { Verdict } from "./Verdict";

/** The chosen score shows this long before the next criterion comes. */
export const NEXT_MS = 220;
const END = CRITERIA.length;

/** Phone: a sheet along the bottom edge, one criterion at a time, then the radar and the note. */
export function RatingSheet({ id, rating, onClose, opener }: LayoutProps) {
  const { loaded, scores, avg, tier, revealed, reveals } = rating;
  const nameId = useId();
  // Opens on the first criterion without a score; on the note when there is none left.
  const [chosen, setChosen] = useState<number | null>(null);
  const firstEmpty = CRITERIA.findIndex((c) => scores[c.n] === undefined);
  const step = chosen ?? (firstEmpty === -1 ? END : firstEmpty);
  const next = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(next.current), []);
  const go = (to: number) => {
    clearTimeout(next.current);
    setChosen(Math.min(END, Math.max(0, to)));
  };

  const dialog = useNotesDialog({
    ready: loaded,
    onClose,
    opener,
    closeOutside: true,
    view: `${step} ${revealed}`,
  });
  // From one criterion to the next, the focus follows on its scale (a keyboard in a narrow window).
  const { ref } = dialog;
  // biome-ignore lint/correctness/useExhaustiveDependencies: at each new criterion
  useLayoutEffect(() => {
    if (chosen === null) return;
    ref.current?.querySelector<HTMLElement>('[role="radio"][tabindex="0"]')?.focus({ preventScroll: true });
  }, [step]);

  const criterion = CRITERIA[step];
  const draw = reveals + 1;

  return (
    <>
      <div className={styles.veil} data-no-drag="" data-own-motion="" />
      <div {...dialog} id={id} className={styles.sheet}>
        {loaded && (
          <>
            <div className={styles.head}>
              {/* biome-ignore lint/a11y/useSemanticElements: a <fieldset> would bring its own box and legend */}
              <div className={styles.dots} role="group" aria-label="Critères">
                {CRITERIA.map((c, i) => (
                  <button
                    key={c.n}
                    type="button"
                    className={styles.dot}
                    aria-label={c.short}
                    aria-current={i === step ? "step" : undefined}
                    data-done={i < step || scores[c.n] !== undefined || undefined}
                    onClick={() => go(i)}
                  />
                ))}
              </div>
              {criterion ? (
                <button type="button" className={buttons.tool} onClick={onClose}>
                  Fermer
                </button>
              ) : (
                <button type="button" className={buttons.tool} onClick={() => go(0)}>
                  Revoir
                </button>
              )}
            </div>
            {criterion ? (
              <div key={criterion.n} className={styles.question}>
                <MediaFrame media={criterion.media} active className={styles.media} />
                <h2 id={nameId} className={styles.name}>
                  {criterion.short}
                </h2>
                <ScoreScale
                  labelledBy={nameId}
                  value={scores[criterion.n]}
                  onPick={(s, direct) => {
                    go(step);
                    if (s !== scores[criterion.n]) rating.rate(criterion.n, s);
                    if (direct) next.current = setTimeout(() => setChosen(step + 1), NEXT_MS);
                  }}
                  className={styles.scale}
                />
                <div className={styles.nav}>
                  <button
                    type="button"
                    className={buttons.tool}
                    disabled={step === 0}
                    onClick={() => go(step - 1)}
                  >
                    Précédent
                  </button>
                  <button
                    type="button"
                    className={buttons.tool}
                    onClick={() => {
                      rating.unrate(criterion.n);
                      go(step + 1);
                    }}
                  >
                    Sans note
                  </button>
                </div>
              </div>
            ) : (
              <div className={styles.end}>
                <Radar scores={scores} draw={revealed ? draw : 0} className={styles.radar} />
                <output className={styles.result}>
                  {revealed && avg !== null && (
                    <Verdict key={draw} avg={avg} tier={tier} animate className={styles.verdict} />
                  )}
                </output>
                {revealed ? (
                  <div className={styles.actions}>
                    {tier && (
                      <button type="button" className={styles.rank} onClick={rating.rank}>
                        {`Classer en ${tier.label}`}
                      </button>
                    )}
                    <button type="button" className={buttons.tool} onClick={onClose}>
                      Fermer
                    </button>
                  </div>
                ) : (
                  <div className={styles.ask}>
                    <button
                      type="button"
                      className={buttons.tool}
                      disabled={avg === null}
                      onClick={rating.reveal}
                    >
                      Afficher la note
                    </button>
                    <button type="button" className={buttons.tool} onClick={onClose}>
                      Fermer
                    </button>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
