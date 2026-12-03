import { MediaFrame } from "../content/MediaFrame";
import { CRITERIA } from "../content/media";
import { usePageTitle } from "../ui/usePageTitle";
import styles from "./CriteriaPage.module.css";

export function CriteriaPage() {
  usePageTitle("Critères");
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Critères</h1>
      {CRITERIA.map((c) => (
        <article key={c.n} className={styles.criterion}>
          <div>
            <h2 className={styles.name}>
              <span className={styles.num}>{c.n}</span>
              {c.title}
            </h2>
            {c.description && <p className={styles.description}>{c.description}</p>}
          </div>
          <MediaFrame media={c.media} active />
        </article>
      ))}
    </main>
  );
}
