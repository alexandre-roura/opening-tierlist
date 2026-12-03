import { Link, Outlet } from "react-router";
import styles from "./App.module.css";
import { useRankedCount } from "./db/hooks";
import { DevReset } from "./dev/DevReset";

export function App() {
  const ranked = useRankedCount() ?? 0;
  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <Link to="/" className={styles.brand}>
          Openings
        </Link>
        <div className={styles.tools}>
          {import.meta.env.DEV && <DevReset />}
          <span className={styles.counter}>{`${ranked} ${ranked < 2 ? "classé" : "classés"}`}</span>
        </div>
      </header>
      <Outlet />
    </div>
  );
}
