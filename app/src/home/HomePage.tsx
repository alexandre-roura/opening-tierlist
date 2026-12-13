import { useState } from "react";
import { Link } from "react-router";
import buttons from "../ui/buttons.module.css";
import { usePageTitle } from "../ui/usePageTitle";
import styles from "./HomePage.module.css";
import { StartDialog } from "./StartDialog";

export function HomePage() {
  usePageTitle(null);
  // Opens on every click, even with a game in progress (decision 1).
  const [asking, setAsking] = useState(false);

  return (
    <main className={styles.home}>
      <section className={styles.titleslide} aria-labelledby="home-title">
        <h1 id="home-title" className={styles.title}>
          Tier list Openings
        </h1>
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
