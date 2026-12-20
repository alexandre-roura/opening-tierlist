import {
  type CSSProperties,
  type KeyboardEvent,
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { CRITERIA } from "../content/media";
import { useScores } from "../db/hooks";
import { clearScores, setScore } from "../db/ratings";
import {
  average,
  type CriterionN,
  formatAverage,
  SCORE_MAX,
  SCORE_MIN,
  type Score,
  type Scores,
  suggestTier,
} from "../domain/rating";
import type { TierDef } from "../domain/tiers";
import { useUi } from "../state/ui";
import buttons from "../ui/buttons.module.css";
import { inScreen } from "../ui/inScreen";
import { moveReplayed, rankCurrent } from "./commands";
import styles from "./RatingPopover.module.css";

const SCALE = Array.from({ length: SCORE_MAX - SCORE_MIN + 1 }, (_, i) => (SCORE_MIN + i) as Score);

type Props = {
  id: string;
  themeId: string;
  /** Sorted best first: the suggestion is spread over them. */
  tiers: readonly TierDef[];
  onClose: () => void;
  /** « Noter »: gets the focus back when the popover closes with the focus inside, and is no outside click. */
  opener: RefObject<HTMLElement | null>;
  /** The card floats at the bottom of the screen: the popover sits above it. */
  above?: boolean;
  /** « Classer en X » when the opening on screen is not the game's. */
  onRank?: (tier: TierDef["id"]) => void;
  /** From the menu of a tile: opens there, under the name of the opening (no player shows it). */
  at?: { x: number; y: number };
  title?: string;
};

/**
 * « Noter »: the five criteria rated 1 to 5, their average and the tier it points to. Not modal: the video keeps
 * playing and the board stays usable. Escape, N, Fermer or a click outside close it.
 */
export function RatingPopover({
  id,
  themeId,
  tiers,
  onClose,
  opener,
  above = false,
  onRank,
  at,
  title,
}: Props) {
  const stored = useScores(themeId);
  // What was just picked shows at once, before IndexedDB answers: two quick arrow presses make two steps.
  const [picked, setPicked] = useState<Scores>({});
  const scores: Scores = { ...stored, ...picked };
  const loaded = stored !== undefined;
  const rate = (n: CriterionN, s: Score) => {
    setPicked((p) => ({ ...p, [n]: s }));
    setScore(themeId, n, s).catch(console.error);
  };
  const clear = () => {
    setPicked({});
    clearScores(themeId).catch(console.error);
  };
  const ref = useRef<HTMLDivElement>(null);
  const focused = useRef(false);
  const avg = average(scores);
  const tier = suggestTier(scores, tiers);
  // « Classer en X »: the same command as a click on that tier's letter (a replayed opening moves), then closes.
  const rankSuggested = () => {
    const ui = useUi.getState();
    if (!tier || ui.drag !== null || ui.editingTiers) return;
    if (onRank) {
      onRank(tier.id);
      onClose();
      return;
    }
    const run =
      ui.replay?.themeId === themeId
        ? moveReplayed(tier.id, undefined, themeId)
        : rankCurrent(tier.id, undefined, themeId);
    run.catch(console.error);
    onClose();
  };

  // Once the stored scores are in, the focus goes to the first criterion (on its chosen score, if any).
  useLayoutEffect(() => {
    if (!loaded || focused.current) return;
    focused.current = true;
    ref.current?.querySelector<HTMLElement>('[role="radio"][tabindex="0"]')?.focus({ preventScroll: true });
  }, [loaded]);

  // In the Liste the row may be at the bottom of the screen: the notes below it come into view.
  const inList = onRank !== undefined && !at;
  const x = at?.x;
  const y = at?.y;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || x === undefined || y === undefined) return;
    const { left, top } = inScreen(el, x, y);
    el.style.setProperty("--x", left);
    el.style.setProperty("--y", top);
  }, [x, y]);
  useLayoutEffect(() => {
    if (inList) ref.current?.scrollIntoView?.({ block: "nearest" });
  }, [inList]);

  // Closing with the focus inside gives it back to « Noter ».
  useLayoutEffect(() => {
    const el = ref.current;
    return () => {
      if (el?.contains(document.activeElement)) opener.current?.focus({ preventScroll: true });
    };
  }, [opener]);

  // A press anywhere else closes it (the opener toggles it on its own).
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node | null;
      if (t && (ref.current?.contains(t) || opener.current?.contains(t))) return;
      onClose();
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [onClose, opener]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape" || e.key === "n" || e.key === "N") {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <div
      ref={ref}
      id={id}
      role="dialog"
      aria-label={title ? `Notes de « ${title} »` : "Notes"}
      className={[styles.popover, above && styles.above, at && styles.at].filter(Boolean).join(" ")}
      data-no-drag
      data-own-motion=""
      onKeyDown={onKeyDown}
    >
      {title && <p className={styles.title}>{title}</p>}
      <div className={styles.head}>
        <output className={styles.result} aria-live="polite">
          <span className={styles.avgLabel}>Moyenne</span>
          <span className={styles.avg}>{avg === null ? "–" : formatAverage(avg)}</span>
          {tier && (
            <span
              className={styles.pastille}
              style={{ "--c": `var(--tier-${tier.color})` } as CSSProperties}
              data-suggested-tier={tier.id}
            >
              <span className={styles.srOnly}>Suggestion : </span>
              {tier.label}
            </span>
          )}
        </output>
        {avg !== null && (
          <button type="button" className={styles.tool} onClick={clear}>
            Effacer
          </button>
        )}
        <button type="button" className={styles.close} aria-label="Fermer" onClick={onClose}>
          <svg
            width="14"
            height="14"
            viewBox="0 0 14 14"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M2 2l10 10M12 2L2 12" />
          </svg>
        </button>
      </div>
      {tier && (
        <div className={styles.verdict}>
          <button type="button" className={buttons.tool} onClick={rankSuggested}>
            {`Classer en ${tier.label}`}
          </button>
        </div>
      )}
      <div className={styles.criteria}>
        {CRITERIA.map((c) => (
          <ScoreRow key={c.n} name={c.title} value={scores[c.n]} onChange={(s) => rate(c.n, s)} />
        ))}
      </div>
    </div>
  );
}

/** One criterion: its name and a 1–5 radio group (arrows, Home/End and the digits pick a score). */
function ScoreRow({ name, value, onChange }: { name: string; value?: Score; onChange: (s: Score) => void }) {
  const labelId = useId();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const pick = (s: Score) => {
    if (s !== value) onChange(s);
    buttons.current[s - SCORE_MIN]?.focus();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const now = value ?? null;
    let next: number | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") next = now === null ? SCORE_MIN : now + 1;
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") next = now === null ? SCORE_MIN : now - 1;
    else if (e.key === "Home") next = SCORE_MIN;
    else if (e.key === "End") next = SCORE_MAX;
    else {
      // By physical key, like the rank shortcuts: on AZERTY the top row types & é " ' ( without Shift.
      const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1] ?? (/^\d$/.test(e.key) ? e.key : undefined);
      if (digit !== undefined) next = Number(digit);
    }
    if (next === null || next < SCORE_MIN || next > SCORE_MAX) return;
    e.preventDefault();
    pick(next as Score);
  };
  // Roving focus: the chosen score, else the first one, is the group's only Tab stop.
  const stop = value ?? SCORE_MIN;
  return (
    <div className={styles.row}>
      <span id={labelId} className={styles.name}>
        {name}
      </span>
      <div role="radiogroup" aria-labelledby={labelId} className={styles.scale} onKeyDown={onKeyDown}>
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
            className={styles.score}
            onClick={() => pick(s)}
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}
