import { useEffect } from "react";
import { useUi } from "../state/ui";
import { undoLast } from "./commands";
import styles from "./UndoToast.module.css";

export const TOAST_MS = 3500;

/** Inverted toast after each rank, move or skip, with « Annuler ». The live region stays mounted. */
export function UndoToast() {
  const toast = useUi((s) => s.toast);
  const clearToast = useUi((s) => s.clearToast);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => {
      if (useUi.getState().toast?.id === toast.id) clearToast();
    }, TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast, clearToast]);

  return (
    <div role="status" className={styles.region}>
      {toast && (
        <div key={toast.id} className={styles.toast}>
          <span>{toast.text}</span>
          {toast.undoable && (
            <button
              type="button"
              onClick={() => {
                clearToast();
                void undoLast();
              }}
            >
              Annuler
            </button>
          )}
        </div>
      )}
    </div>
  );
}
