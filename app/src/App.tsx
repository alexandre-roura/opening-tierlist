import { Link, NavLink, Outlet, useMatch } from "react-router";
import styles from "./App.module.css";
import { DevReset } from "./dev/DevReset";

const MENU = [
  { to: "/partie", label: "Partie" },
  { to: "/liste", label: "Liste" },
  { to: "/criteres", label: "Critères" },
  { to: "/parametres", label: "Paramètres" },
] as const;

export function App() {
  // The game keeps its bare header (name only); the other app pages get the menu of mockup O.
  const inGame = useMatch("/partie") !== null;

  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <Link to="/" className={styles.brand}>
          Openings
        </Link>
        <div className={styles.tools}>
          {!inGame && (
            <nav className={styles.menu} aria-label="Menu principal">
              {MENU.map(({ to, label }) => (
                <NavLink key={to} to={to} className={styles.menuLink}>
                  {label}
                </NavLink>
              ))}
            </nav>
          )}
          {import.meta.env.DEV && <DevReset />}
        </div>
      </header>
      <Outlet />
    </div>
  );
}
