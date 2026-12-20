import { useEffect, useLayoutEffect, useReducer, useRef } from "react";
import { useNavigate } from "react-router";
import { MediaFrame } from "../content/MediaFrame";
import { SoundClip } from "../content/SoundClip";
import { DEFAULT_SOUND, type Sound } from "../player/sound";
import { useSettings } from "../settings/useSettings";
import buttons from "../ui/buttons.module.css";
import { usePageTitle } from "../ui/usePageTitle";
import styles from "./IntroPage.module.css";
import { type NavAction, slideNav } from "./slideNav";
import { INTRO_SLIDES, type Slide } from "./slides";

const COUNT = INTRO_SLIDES.length;
/** How long the leaving slide stays visible under the falling one (the `hold` animation). */
const HOLD_MS = 700;

type State = { index: number; leaving: number | null; done: boolean };
type Action = NavAction | "exit" | "settle";

function reduce(s: State, a: Action): State {
  if (s.done) return s;
  if (a === "exit") return { ...s, done: true };
  if (a === "settle") return s.leaving === null ? s : { ...s, leaving: null };
  const n = slideNav(s.index, a, COUNT);
  if (n === "done") return { ...s, done: true };
  if (n === s.index) return s;
  return { index: n, leaving: s.index, done: false };
}

/**
 * The intro slideshow (mockup L): seven slides stacked in one grid cell. The active one falls
 * and bounces in over the leaving one, which stays visible during the hold. Every slide renders its media
 * from the start, hidden: they are ready when their slide comes. The end of the deck, « Passer l'intro » and Escape go to the game.
 */
export function IntroPage() {
  usePageTitle("Intro");
  const navigate = useNavigate();
  const sound = useSettings()?.sound ?? DEFAULT_SOUND;
  const [{ index, leaving, done }, dispatch] = useReducer(reduce, { index: 0, leaving: null, done: false });
  const nextRef = useRef<HTMLButtonElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const activeRef = useRef<HTMLElement>(null);
  const left = useRef(false);
  const last = index === COUNT - 1;

  useEffect(() => {
    nextRef.current?.focus();
  }, []);

  // « Précédent » just got disabled under the focus (first slide): the focus goes to « Suivant », not to the page.
  useLayoutEffect(() => {
    if (index === 0 && document.activeElement === backRef.current) nextRef.current?.focus();
  }, [index]);

  useEffect(() => {
    if (!done || left.current) return;
    left.current = true;
    navigate("/partie");
  }, [done, navigate]);

  useEffect(() => {
    if (leaving === null) return;
    const t = setTimeout(() => dispatch("settle"), HOLD_MS);
    return () => clearTimeout(t);
  }, [leaving]);

  // The slide that becomes visible plays its video (as the mockup's go()).
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs on each slide change; activeRef then points at the new slide
  useEffect(() => {
    for (const v of activeRef.current?.querySelectorAll("video") ?? []) {
      v.play()?.catch(() => {});
    }
  }, [index]);

  // Bound at commit (layout effect), not after paint: a key pressed as soon as the first slide shows is not lost.
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "ArrowRight" || e.key === "PageDown") {
        e.preventDefault();
        dispatch("next");
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        dispatch("prev");
      } else if (e.key === "Escape") {
        dispatch("exit");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <section className={styles.show} aria-roledescription="diaporama" aria-label="Intro" data-own-motion="">
      <h1 className={styles.sr}>Intro</h1>
      <div className={styles.top}>
        <button type="button" className={styles.skip} onClick={() => dispatch("exit")}>
          Passer l'intro
        </button>
      </div>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/noStaticElementInteractions: a click anywhere on the stage is a shortcut; the keyboard has → and « Suivant » */}
      <div className={styles.stage} onClick={() => dispatch("next")}>
        <div className={styles.deck}>
          {INTRO_SLIDES.map((slide, i) => {
            const on = i === index;
            const was = i === leaving;
            const state = on ? `${styles.on} ${styles.in}` : was ? `${styles.was} ${styles.out}` : "";
            return (
              <article
                // biome-ignore lint/suspicious/noArrayIndexKey: the deck is a fixed list
                key={i}
                ref={on ? activeRef : undefined}
                className={`${styles.slide} ${slide.kind === "end" ? styles.end : ""} ${state}`}
                aria-hidden={!on}
              >
                <SlideContent slide={slide} on={on} sound={sound} />
              </article>
            );
          })}
        </div>
      </div>
      <p className={styles.sr} aria-live="polite">{`Diapositive ${index + 1} sur ${COUNT}`}</p>
      <div className={styles.bar}>
        {/* biome-ignore lint/a11y/useSemanticElements: a row of buttons, not a form; a fieldset would need a visible legend */}
        <div className={styles.dots} role="group" aria-label="Diapositives">
          {INTRO_SLIDES.map((_, k) => (
            <button
              // biome-ignore lint/suspicious/noArrayIndexKey: the deck is a fixed list
              key={k}
              type="button"
              className={styles.dot}
              aria-label={`Diapositive ${k + 1}`}
              aria-current={k === index ? "true" : undefined}
              onClick={() => dispatch({ to: k })}
            />
          ))}
        </div>
        <div className={styles.nav}>
          <button
            ref={backRef}
            type="button"
            className={`${buttons.tool} ${styles.navButton} ${styles.back}`}
            disabled={index === 0}
            onClick={() => dispatch("prev")}
          >
            Précédent
          </button>
          <button
            ref={nextRef}
            type="button"
            className={`${buttons.tool} ${styles.navButton} ${last ? styles.go : ""}`}
            onClick={() => dispatch("next")}
          >
            {last ? "Lancer la partie" : "Suivant"}
          </button>
        </div>
      </div>
    </section>
  );
}

function SlideContent({ slide, on, sound }: { slide: Slide; on: boolean; sound: Sound }) {
  if (slide.kind === "end") return <h2 className={styles.title}>{slide.title}</h2>;
  if (slide.kind === "bullets") {
    return (
      <>
        <h2 className={styles.title}>{slide.title}</h2>
        <ul className={styles.bullets}>
          {slide.bullets.map((b) => (
            <li key={b}>{b}</li>
          ))}
        </ul>
      </>
    );
  }
  const { criterion } = slide;
  return (
    <>
      <h2 className={styles.title}>
        <span className={styles.n}>{criterion.n}.</span> {criterion.title}
      </h2>
      <div className={styles.crit}>
        {criterion.clip ? (
          <SoundClip clip={criterion.clip} on={on} sound={sound} className={styles.frame} />
        ) : (
          <MediaFrame media={criterion.media} active className={styles.frame} />
        )}
      </div>
    </>
  );
}
