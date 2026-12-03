import { Link, Outlet } from "react-router";
import styles from "./App.module.css";

export function App() {
  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <Link to="/" className={styles.brand}>
          Openings
        </Link>
        <div className={styles.counter} />
      </header>
      <Outlet />
    </div>
  );
}
