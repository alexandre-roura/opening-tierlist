import { Link, NavLink, Outlet } from "react-router";
import styles from "./App.module.css";
import { PauseDot } from "./autosave/PauseDot";
import { DevReset } from "./dev/DevReset";
import { ThemeButton } from "./theme/ThemeButton";

const MENU = [
  { to: "/partie", label: "Partie" },
  { to: "/liste", label: "Liste" },
  { to: "/criteres", label: "Critères" },
  { to: "/youtube-music", label: "Musique" },
  { to: "/parametres", label: "Paramètres" },
] as const;

export function App() {
  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <Link to="/" className={styles.brand}>
          Openings
        </Link>
        <div className={styles.tools}>
          <nav className={styles.menu} aria-label="Menu principal">
            {MENU.map(({ to, label }) => (
              <NavLink key={to} to={to} className={styles.menuLink}>
                {label}
                {to === "/parametres" && <PauseDot />}
              </NavLink>
            ))}
          </nav>
          <ThemeButton />
          {import.meta.env.DEV && <DevReset />}
        </div>
      </header>
      <Outlet />
    </div>
  );
}
