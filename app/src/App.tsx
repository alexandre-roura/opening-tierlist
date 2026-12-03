import { Link, Outlet } from "react-router";
import styles from "./App.module.css";
import { useRankedCount } from "./db/hooks";

export function App() {
  const ranked = useRankedCount() ?? 0;
  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <Link to="/" className={styles.brand}>
          Openings
        </Link>
        <span className={styles.counter}>{`${ranked} ${ranked === 1 ? "classé" : "classés"}`}</span>
      </header>
      <Outlet />
    </div>
  );
}
