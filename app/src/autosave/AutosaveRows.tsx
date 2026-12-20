import { useLiveQuery } from "dexie-react-hooks";
import { type ReactNode, useEffect, useRef } from "react";
import settings from "../settings/SettingsPage.module.css";
import buttons from "../ui/buttons.module.css";
import styles from "./AutosaveRows.module.css";
import {
  chooseExistingFile,
  chooseNewFile,
  replaceFile,
  restoreFromFile,
  resumeAutosave,
  retryAutosave,
  stopAutosave,
  useAutosave,
} from "./autosave";
import { canAutosave } from "./file";
import { isPaused, type Status } from "./saver";
import { getTarget } from "./store";

/** « Enregistré à 21:04 », with the date when it is not today; `paused`: « Dernière sauvegarde à 21:04 ». */
export function savedText(exportedAt: string | null, paused = false, now = new Date()): string {
  const saved = paused ? "Dernière sauvegarde" : "Enregistré";
  const at = new Date(exportedAt ?? Number.NaN);
  if (Number.isNaN(at.getTime())) return "Jamais enregistré";
  const time = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" }).format(at);
  if (at.toDateString() === now.toDateString()) return `${saved} à ${time}`;
  const year = at.getFullYear() === now.getFullYear() ? undefined : "numeric";
  const day = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year }).format(at);
  return `${saved} le ${day} à ${time}`;
}

function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className={settings.set}>
      <span className={settings.label}>{label}</span>
      {children}
    </div>
  );
}

function Tool({ label, onClick }: { label: string; onClick: () => Promise<unknown> }) {
  return (
    <button type="button" className={buttons.tool} onClick={() => onClick().catch(console.error)}>
      {label}
    </button>
  );
}

const CHOOSE = (
  <div className={settings.acts}>
    <Tool label="Nouveau fichier" onClick={chooseNewFile} />
    <Tool label="Fichier existant" onClick={chooseExistingFile} />
  </div>
);

/** Why the saves are paused, and the way out. */
function Pause({ status }: { status: Status }) {
  switch (status.kind) {
    case "permission":
      return (
        <Row label="Autorisation du navigateur à redonner">
          <Tool label="Reprendre" onClick={resumeAutosave} />
        </Row>
      );
    case "fuller":
      return (
        <Row label={`Openings classés : ${status.inFile} dans le fichier, ${status.here} ici`}>
          <div className={settings.acts}>
            <Tool label="Importer le fichier" onClick={restoreFromFile} />
            <Tool label="Remplacer le fichier" onClick={replaceFile} />
          </div>
        </Row>
      );
    case "unknown":
      return (
        <Row label="Fichier non reconnu">
          <Tool label="Remplacer le fichier" onClick={replaceFile} />
        </Row>
      );
    case "missing":
      return <Row label="Fichier introuvable">{CHOOSE}</Row>;
    case "failed":
      return (
        <Row label="Enregistrement impossible">
          <Tool label="Réessayer" onClick={retryAutosave} />
        </Row>
      );
    default:
      return null;
  }
}

/** « Sauvegarde automatique » in Paramètres: nothing at all in a browser that cannot write to a file. */
export function AutosaveRows() {
  const status = useAutosave((s) => s.status);
  const file = useLiveQuery(async () => {
    const target = await getTarget();
    return target ? { name: target.name, exportedAt: target.exportedAt } : null;
  });
  const stop = useRef<HTMLButtonElement>(null);
  const paused = isPaused(status);

  // The button that ended the pause is gone with its row: the focus goes to the one that stays.
  const was = useRef(paused);
  useEffect(() => {
    if (was.current && !paused && document.activeElement === document.body) stop.current?.focus();
    was.current = paused;
  }, [paused]);

  if (!canAutosave() || file === undefined) return null;
  if (file === null) return <Row label="Sauvegarde automatique">{CHOOSE}</Row>;
  return (
    <>
      <Row label={paused ? "Sauvegarde automatique en pause" : "Sauvegarde automatique"}>
        <button
          ref={stop}
          type="button"
          className={buttons.tool}
          onClick={() => stopAutosave().catch(console.error)}
        >
          Arrêter
        </button>
      </Row>
      <Pause status={status} />
      <Row label={file.name}>
        <span className={styles.saved}>
          {status.kind === "pending" ? "Enregistrement…" : savedText(file.exportedAt, paused)}
        </span>
      </Row>
    </>
  );
}
