import { type CSSProperties, useEffect, useState } from "react";
import { Link } from "react-router";
import buttons from "../ui/buttons.module.css";
import { usePageTitle } from "../ui/usePageTitle";
import styles from "./HomePage.module.css";
import { StartDialog } from "./StartDialog";

const TITLE = "Tier list Openings";
/** The letters fall once per visit, not at every return to this page. */
let fallen = false;

/** The title, its letters falling into place one after the other (the intro's bounce). */
function Title({ className }: { className: string | undefined }) {
  const [falls] = useState(() => !fallen);
  useEffect(() => {
    fallen = true;
  }, []);
  let n = 0;
  return (
    <h1 id="home-title" className={className} aria-label={TITLE} data-falls={falls || undefined}>
      {TITLE.split(" ").map((word, i) => (
        <span key={word} className={styles.word} aria-hidden="true">
          {i > 0 && " "}
          {[...word].map((letter) => {
            n += 1;
            return (
              <span key={n} className={styles.letter} style={{ "--n": n } as CSSProperties}>
                {letter}
              </span>
            );
          })}
        </span>
      ))}
    </h1>
  );
}

export function HomePage() {
  usePageTitle(null);
  // Opens on every click, even with a game in progress (decision 1).
  const [asking, setAsking] = useState(false);

  return (
    <main className={styles.home}>
      <section className={styles.titleslide} aria-labelledby="home-title">
        <Title className={styles.title} />
        <nav className={styles.menu} aria-label="Menu principal">
          <button type="button" className={buttons.primary} onClick={() => setAsking(true)}>
            Commencer la Tier list
          </button>
          <Link to="/liste" className={`${buttons.tool} ${styles.item}`}>
            Liste
          </Link>
          <Link to="/criteres" className={`${buttons.tool} ${styles.item}`}>
            Critères
          </Link>
          <Link to="/parametres" className={`${buttons.tool} ${styles.item}`}>
            Paramètres
          </Link>
        </nav>
      </section>
      <StartDialog open={asking} onClose={() => setAsking(false)} />
    </main>
  );
}
