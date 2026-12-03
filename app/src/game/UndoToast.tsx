import { useEffect, useState } from "react";
import { useUi } from "../state/ui";
import { undoLast } from "./commands";
import styles from "./UndoToast.module.css";

export const TOAST_MS = 3500;

/** Inverted toast after each rank, move or skip, with « Annuler ». The live region stays mounted. */
export function UndoToast() {
  const toast = useUi((s) => s.toast);
  const clearToast = useUi((s) => s.clearToast);
  // Hovered or holding the focus (on « Annuler »): the toast stays; it gets a full 3.5s again once left.
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const held = hovered || focused;

  useEffect(() => {
    if (!toast || held) return;
    const timer = setTimeout(() => {
      if (useUi.getState().toast?.id === toast.id) clearToast();
    }, TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast, clearToast, held]);

  // The toast element goes away with its pointer and focus: no leave or blur event may follow.
  if (!toast && (hovered || focused)) {
    setHovered(false);
    setFocused(false);
  }

  return (
    <div role="status" className={styles.region}>
      {toast && (
        // biome-ignore lint/a11y/noStaticElementInteractions: hover and focus only pause the dismiss timer
        <div
          key={toast.id}
          className={styles.toast}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          onFocus={() => setFocused(true)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
          }}
        >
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
