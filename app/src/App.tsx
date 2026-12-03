import { Link, Outlet } from "react-router";
import styles from "./App.module.css";
import { DevReset } from "./dev/DevReset";

export function App() {
  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <Link to="/" className={styles.brand}>
          Openings
        </Link>
        <div className={styles.tools}>{import.meta.env.DEV && <DevReset />}</div>
      </header>
      <Outlet />
    </div>
  );
}
