import { Link } from "react-router";
import buttons from "../ui/buttons.module.css";
import { usePageTitle } from "../ui/usePageTitle";
import styles from "./HomePage.module.css";

export function HomePage() {
  usePageTitle(null);

  return (
    <main className={styles.home}>
      <section className={styles.titleslide} aria-labelledby="home-title">
        <h1 id="home-title" className={styles.title}>
          Tier list Openings
        </h1>
        <nav className={styles.menu} aria-label="Menu principal">
          {/* No action until the "have you played before?" dialog lands (Task 6). */}
          <button type="button" className={buttons.primary}>
            Commencer la Tierlist
          </button>
          <Link to="/criteres" className={`${buttons.tool} ${styles.item}`}>
            Critères
          </Link>
          <Link to="/parametres" className={`${buttons.tool} ${styles.item}`}>
            Paramètres
          </Link>
        </nav>
      </section>
    </main>
  );
}
