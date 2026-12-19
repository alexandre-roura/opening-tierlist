import { type CSSProperties, type KeyboardEvent, useRef } from "react";
import { SCORE_MAX, SCORE_MIN, type Score } from "../domain/rating";
import styles from "./ScoreScale.module.css";

const SCALE = Array.from({ length: SCORE_MAX - SCORE_MIN + 1 }, (_, i) => (SCORE_MIN + i) as Score);

type Props = {
  labelledBy: string;
  value: Score | undefined;
  /** `direct`: a press or a digit (a choice made, even the same one), not an arrow moving along the scale. */
  onPick: (s: Score, direct: boolean) => void;
  className?: string;
};

/** The 1–5 radio group of one criterion (arrows, Home/End and the digits pick a score); each layout styles it. */
export function ScoreScale({ labelledBy, value, onPick, className }: Props) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const pick = (s: Score, direct: boolean) => {
    if (s !== value || direct) onPick(s, direct);
    buttons.current[s - SCORE_MIN]?.focus();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    let next: number | null = null;
    let direct = false;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") next = value === undefined ? SCORE_MIN : value + 1;
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown")
      next = value === undefined ? SCORE_MIN : value - 1;
    else if (e.key === "Home") next = SCORE_MIN;
    else if (e.key === "End") next = SCORE_MAX;
    else {
      // By physical key, like the rank shortcuts: on AZERTY the top row types & é " ' ( without Shift.
      const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1] ?? (/^\d$/.test(e.key) ? e.key : undefined);
      if (digit !== undefined) {
        next = Number(digit);
        direct = true;
      }
    }
    if (next === null || next < SCORE_MIN || next > SCORE_MAX) return;
    e.preventDefault();
    pick(next as Score, direct);
  };
  // The thumb glides between scores; from none it appears in place (a new one), to none it fades where it was.
  const thumb = useRef({ value, at: value ?? SCORE_MIN, n: 0 });
  if (thumb.current.value !== value) {
    const t = thumb.current;
    thumb.current = { value, at: value ?? t.at, n: t.value === undefined ? t.n + 1 : t.n };
  }
  const { at, n } = thumb.current;
  // Roving focus: the chosen score, else the first one, is the group's only Tab stop.
  const stop = value ?? SCORE_MIN;
  return (
    <div
      role="radiogroup"
      aria-labelledby={labelledBy}
      className={className ? `${styles.scale} ${className}` : styles.scale}
      onKeyDown={onKeyDown}
    >
      <span
        key={n}
        className={styles.thumb}
        style={{ "--at": at - SCORE_MIN } as CSSProperties}
        data-new={n > 0 || undefined}
        data-off={value === undefined || undefined}
        aria-hidden="true"
      />
      {SCALE.map((s) => (
        // biome-ignore lint/a11y/useSemanticElements: styled score buttons; native radios would need hiding
        <button
          key={s}
          ref={(el) => {
            buttons.current[s - SCORE_MIN] = el;
          }}
          type="button"
          role="radio"
          aria-checked={value === s}
          tabIndex={s === stop ? 0 : -1}
          onClick={() => pick(s, true)}
        >
          {s}
        </button>
      ))}
    </div>
  );
}
