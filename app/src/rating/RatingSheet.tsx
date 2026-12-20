import { type PointerEvent, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { MediaFrame } from "../content/MediaFrame";
import { CRITERIA } from "../content/media";
import buttons from "../ui/buttons.module.css";
import { reducedMotion } from "../ui/media";
import { Linger, play, still, useLeave } from "./motion";
import { Radar } from "./Radar";
import type { LayoutProps } from "./RatingPanel";
import styles from "./RatingSheet.module.css";
import { ScoreScale } from "./ScoreScale";
import { useNotesDialog } from "./useNotesDialog";
import { Verdict } from "./Verdict";

/** The chosen score shows this long before the next criterion comes. */
export const NEXT_MS = 220;
const SLIDE_MS = 340;
/** A finger moving this far sideways is a swipe; that far, or that fast (px/ms), it changes criterion. */
const SWIPE_START = 10;
const SWIPE_FAR = 70;
const SWIPE_FAST = 0.4;
const END = CRITERIA.length;

const layerOf = (stage: HTMLElement | null, i: number) =>
  stage?.querySelector<HTMLElement>(`[data-step="${i}"]`);

/** How far `el` is off its place sideways, on its way there. */
const shift = (el: Element | null | undefined) =>
  el && typeof DOMMatrix === "function" ? new DOMMatrix(getComputedStyle(el).transform).m41 : 0;

/** Phone: a sheet along the bottom edge, one criterion at a time, then the radar and the note. */
export function RatingSheet({ id, title, rating, onClose, opener, leaving, onGone }: LayoutProps) {
  const { loaded, scores, avg, tier, revealed, reveals } = rating;
  const nameId = useId();
  // Opens on the first criterion without a score; on the note when there is none left.
  const [chosen, setChosen] = useState<number | null>(null);
  const firstEmpty = CRITERIA.findIndex((c) => scores[c.n] === undefined);
  const step = chosen ?? (firstEmpty === -1 ? END : firstEmpty);
  /** The criterion on its way out. */
  const [out, setOut] = useState<number | null>(null);
  /** The next or previous one, pulled along by the finger. */
  const [peek, setPeek] = useState<number | null>(null);
  /** Where nothing slides any more: only there do the media load, so that they never cost a frame. */
  const [settled, setSettled] = useState<number | null>(null);
  const next = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(next.current), []);
  const stage = useRef<HTMLDivElement>(null);
  const question = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  /** How far the finger has pulled the criterion: the slide goes on from there. */
  const pulled = useRef(0);
  const go = (to: number) => {
    clearTimeout(next.current);
    const target = Math.min(END, Math.max(0, to));
    if (target !== step) {
      // Still sliding in: it leaves from where it is.
      pulled.current = shift(step === END ? end.current : layerOf(stage.current, step)) || pulled.current;
      setOut(step);
      setPeek(null);
    }
    setChosen(target);
  };
  const latestGo = useRef(go);
  latestGo.current = go;

  const dialog = useNotesDialog({
    ready: loaded,
    leaving,
    onClose,
    opener,
    title,
    closeOutside: true,
    view: `${step} ${revealed}`,
  });
  const { ref } = dialog;
  useLeave(ref, leaving, onGone, { opacity: 1, transform: "translateY(calc(100% + 1rem))" });

  // From one criterion to the next, the focus follows on its scale (a keyboard in a narrow window).
  // biome-ignore lint/correctness/useExhaustiveDependencies: at each new criterion
  useLayoutEffect(() => {
    if (chosen === null) return;
    ref.current?.querySelector<HTMLElement>('[role="radio"][tabindex="0"]')?.focus({ preventScroll: true });
  }, [step]);

  // --- Motion -----------------------------------------------------------------------------------------------

  const was = useRef<number | null>(null);
  const height = useRef(0);
  /** Ends at once what still moves sideways: a new swipe takes over. */
  const finish = useRef<(() => void) | null>(null);

  // The sheet comes up first, then its media load.
  useEffect(() => {
    if (!loaded) return;
    const t = setTimeout(() => setSettled((s) => s ?? was.current), SLIDE_MS);
    return () => clearTimeout(t);
  }, [loaded]);

  useLayoutEffect(() => {
    if (!loaded) return;
    const from = was.current;
    was.current = step;
    if (from === null || from === step) return;
    const x = pulled.current;
    pulled.current = 0;
    const side = step > from ? 1 : -1;
    const el = (i: number) =>
      i === END ? end.current : from === END || step === END ? question.current : layerOf(stage.current, i);
    // Both move as one strip. The fades are for reduced motion, which keeps nothing else.
    const fade = reducedMotion();
    const stopOut = play(
      el(from),
      [
        { transform: `translateX(${x}px)`, ...(fade && { opacity: 1 }) },
        { transform: `translateX(${-side * 100}%)`, ...(fade && { opacity: 0 }) },
      ],
      { ms: SLIDE_MS, gone: true },
    );
    const stopIn = play(
      el(step),
      [
        { transform: `translateX(calc(${side * 100}% + ${x}px))`, ...(fade && { opacity: 0 }) },
        { transform: "none", ...(fade && { opacity: 1 }) },
      ],
      {
        ms: SLIDE_MS,
        onDone: () => {
          finish.current = null;
          setOut(null);
          setSettled(step);
        },
      },
    );
    const stop = () => {
      stopOut();
      stopIn();
    };
    if (stopIn !== still)
      finish.current = () => {
        stop();
        setOut(null);
        setSettled(step);
      };
    return stop;
  }, [loaded, step]);

  // Taller or shorter (the radar, the note): the sheet glides to its new height, by transforms alone. Shorter, its
  // plate (::before) stays along the bottom edge meanwhile.
  // biome-ignore lint/correctness/useExhaustiveDependencies: whenever the height may have changed
  useLayoutEffect(() => {
    const h = ref.current?.offsetHeight ?? 0;
    const before = height.current;
    height.current = h;
    const by = h - before;
    if (!before || by === 0) return;
    const glide = { ms: 380 };
    const stop = play(ref.current, [{ transform: `translateY(${by}px)` }, { transform: "none" }], glide);
    const stopPlate =
      by < 0 &&
      play(ref.current, [{ transform: `translateY(${-by}px)` }, { transform: "none" }], {
        ...glide,
        pseudo: "::before",
      });
    return () => {
      stop();
      if (stopPlate) stopPlate();
    };
  }, [loaded, step === END, revealed]);

  // The next image is there before its turn.
  useEffect(() => {
    for (const c of CRITERIA) if (c.media?.kind === "image") new Image().src = c.media.src;
  }, []);

  // --- Swipe: left for the next criterion (its score, or its absence, stays as is), right for the previous one ----

  const finger = useRef<{ id: number; x: number; y: number; at: number; swiping: boolean } | null>(null);
  const swiped = useRef(false);
  /** What the finger moves: the criterion alone between two of them, else the whole question, or the end. */
  const held = useRef<HTMLElement | null>(null);
  const hold = (el: HTMLElement | null | undefined) => {
    if (held.current && held.current !== el) held.current.style.transform = "";
    held.current = el ?? null;
    return held.current;
  };
  const pull = (dx: number) => {
    const to = dx < 0 ? step + 1 : step - 1;
    // Between two criteria, the other one follows the finger. Towards the note or back, and where there is nothing
    // further, it resists.
    const strip = step < END && to >= 0 && to < END;
    const x = strip ? dx : dx * 0.25;
    pulled.current = x;
    setPeek(strip && dx !== 0 ? to : null);
    const el = hold(step === END ? end.current : strip ? layerOf(stage.current, step) : question.current);
    if (el) el.style.transform = `translateX(${x}px)`;
    const other = strip && layerOf(stage.current, to);
    if (other) other.style.transform = `translateX(calc(${(to - step) * 100}% + ${x}px))`;
  };
  const onPointerDown = (e: PointerEvent) => {
    swiped.current = false;
    if (e.pointerType !== "touch" || finger.current) return;
    finger.current = { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp, swiping: false };
  };
  const onPointerMove = (e: PointerEvent) => {
    const f = finger.current;
    if (!f || f.id !== e.pointerId) return;
    const dx = e.clientX - f.x;
    if (!f.swiping) {
      if (Math.abs(dx) < SWIPE_START || Math.abs(dx) < Math.abs(e.clientY - f.y)) return;
      f.swiping = true;
      swiped.current = true;
      finish.current?.();
      finish.current = null;
      clearTimeout(next.current);
      e.currentTarget.setPointerCapture?.(e.pointerId);
    }
    pull(dx);
  };
  const onPointerEnd = (e: PointerEvent) => {
    const f = finger.current;
    if (!f || f.id !== e.pointerId) return;
    finger.current = null;
    if (!f.swiping) return;
    const dx = e.clientX - f.x;
    const fast = Math.abs(dx) / Math.max(1, e.timeStamp - f.at) > SWIPE_FAST;
    const to = dx < 0 ? step + 1 : step - 1;
    const el = held.current;
    hold(null);
    if (e.type === "pointerup" && (Math.abs(dx) > SWIPE_FAR || fast) && to >= 0 && to <= END) {
      go(to);
      return;
    }
    const x = pulled.current;
    pulled.current = 0;
    const back = { ms: 380, ease: "--spring" };
    const stop = play(el, [{ transform: `translateX(${x}px)` }, { transform: "none" }], back);
    finish.current = stop;
    if (peek === null) return;
    const rest = `${(peek - step) * 100}%`;
    const stopPeek = play(
      layerOf(stage.current, peek),
      [{ transform: `translateX(calc(${rest} + ${x}px))` }, { transform: `translateX(${rest})` }],
      { ...back, gone: true, onDone: () => setPeek(null) },
    );
    finish.current = () => {
      stop();
      stopPeek();
    };
  };

  const criterion = CRITERIA[step];
  const draw = reveals + 1;
  // On the way to the note or back, the question and the end are both there, the one leaving above the other.
  const asked = step < END ? step : out;
  const shownCriterion = asked === null ? undefined : CRITERIA[asked];
  const away = step === END;
  const layers = [...new Set([out, step, peek])].filter((i): i is number => i !== null && i < END);

  return (
    <>
      <div
        className={styles.veil}
        data-no-drag=""
        data-own-motion=""
        data-leaving={leaving || undefined}
        aria-hidden="true"
      />
      <div {...dialog} id={id} className={styles.sheet}>
        {loaded && (
          <div className={styles.scroll}>
            {title && <p className={styles.title}>{title}</p>}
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
                <span
                  className={styles.here}
                  style={{ transform: `translateX(${Math.min(step, END - 1) * 100}%)` }}
                  data-off={step === END || undefined}
                  aria-hidden="true"
                />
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
            <div
              className={styles.body}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerEnd}
              onPointerCancel={onPointerEnd}
              onClickCapture={(e) => {
                // The end of a swipe over a button is not a press.
                if (swiped.current) e.stopPropagation();
                swiped.current = false;
              }}
            >
              {shownCriterion && (
                <div
                  ref={question}
                  className={styles.question}
                  data-away={away || undefined}
                  inert={away}
                  aria-hidden={away || undefined}
                >
                  <div ref={stage} className={styles.stage}>
                    {layers.map((i) => {
                      const c = CRITERIA[i];
                      return (
                        c && (
                          <div
                            key={c.n}
                            className={styles.layer}
                            data-step={i}
                            aria-hidden={i !== step || undefined}
                            style={i === peek ? { transform: `translateX(${(i - step) * 100}%)` } : undefined}
                          >
                            <MediaFrame
                              media={c.media}
                              active={c.media?.kind === "image" || i === settled || i === out}
                              className={styles.media}
                            />
                            <h2 id={`${nameId}-${c.n}`} className={styles.name}>
                              {c.short}
                            </h2>
                          </div>
                        )
                      );
                    })}
                  </div>
                  {/* It stays where it is from one criterion to the next: the thumb never has to look for it. */}
                  <ScoreScale
                    labelledBy={`${nameId}-${shownCriterion.n}`}
                    value={scores[shownCriterion.n]}
                    onPick={(s, direct) => {
                      go(step);
                      if (s !== scores[shownCriterion.n]) rating.rate(shownCriterion.n, s);
                      if (direct) next.current = setTimeout(() => latestGo.current(step + 1), NEXT_MS);
                    }}
                    className={styles.scale}
                  />
                  <div className={styles.nav}>
                    <button
                      type="button"
                      className={buttons.tool}
                      disabled={asked === 0}
                      onClick={() => go(step - 1)}
                    >
                      Précédent
                    </button>
                    <button
                      type="button"
                      className={buttons.tool}
                      onClick={() => {
                        rating.unrate(shownCriterion.n);
                        go(step + 1);
                      }}
                    >
                      Sans note
                    </button>
                  </div>
                </div>
              )}
              {(away || out === END) && (
                <div
                  ref={end}
                  className={styles.end}
                  data-away={!away || undefined}
                  inert={!away}
                  aria-hidden={!away || undefined}
                >
                  <Radar scores={scores} draw={revealed ? draw : 0} grow className={styles.radar} />
                  <output className={styles.result}>
                    {revealed && avg !== null && (
                      <Verdict key={draw} avg={avg} tier={tier} animate className={styles.verdict} />
                    )}
                  </output>
                  <div className={styles.foot}>
                    <Linger show={!revealed} className={styles.ask}>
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
                    </Linger>
                    {revealed && (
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
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
