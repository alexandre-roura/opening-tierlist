import { useEffect, useRef } from "react";
import type { Backup } from "../db/backup";
import buttons from "../ui/buttons.module.css";
import styles from "./ImportDialog.module.css";

type Props = { backup: Backup | null; onClose: () => void; onMerge: () => void; onReplace: () => void };

const DAY = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" });

function titleOf(backup: Backup): string {
  const date = new Date(backup.exportedAt);
  return Number.isNaN(date.getTime()) ? "Sauvegarde" : `Sauvegarde du ${DAY.format(date)}`;
}

/** « Fusionner » or « Remplacer » the tier list with the chosen backup: a native modal dialog, open while there is one. */
export function ImportDialog({ backup, onClose, onMerge, onReplace }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const open = backup !== null;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: backdrop click; Escape is the keyboard way (cancel)
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby="import-dialog-title"
      data-own-motion=""
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={() => {
        if (open) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {backup && (
        <>
          <div className={styles.head}>
            <h2 id="import-dialog-title" className={styles.title}>
              {titleOf(backup)}
            </h2>
            <button type="button" className={styles.close} aria-label="Fermer" onClick={onClose}>
              <svg
                width="14"
                height="14"
                viewBox="0 0 14 14"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M2 2l10 10M12 2L2 12" />
              </svg>
            </button>
          </div>
          <div className={styles.choices}>
            <button type="button" className={buttons.tool} onClick={onReplace}>
              Remplacer
            </button>
            <button type="button" className={buttons.primary} onClick={onMerge}>
              Fusionner
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
