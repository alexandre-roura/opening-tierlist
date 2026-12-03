import { useEffect, useState } from "react";
import { useUi } from "../state/ui";
import { undoLast } from "./commands";
import styles from "./UndoToast.module.css";

export const TOAST_MS = 3500;
/** Heavy actions (wipe, import): longer to change one's mind. */
export const LONG_TOAST_MS = 8000;

/** Inverted toast after each rank, move or skip (or a heavier action with its own undo), with « Annuler ». The live region stays mounted. */
export function UndoToast() {
  const toast = useUi((s) => s.toast);
  const clearToast = useUi((s) => s.clearToast);
  // Hovered or holding the focus (on « Annuler »): the toast stays; it gets its full duration again once left.
  const [hovered, setHovered] = useState(false);
  // Keyed by toast id: a new toast replaces the focused one without any blur event.
  const [focusedId, setFocusedId] = useState<number | null>(null);
  const focused = toast != null && focusedId === toast.id;
  const held = hovered || focused;

  useEffect(() => {
    if (!toast || held) return;
    const timer = setTimeout(() => {
      if (useUi.getState().toast?.id === toast.id) clearToast();
    }, toast.ms ?? TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast, clearToast, held]);

  // The toast element goes away with its pointer and focus: no leave or blur event may follow.
  if (!toast && (hovered || focusedId !== null)) {
    setHovered(false);
    setFocusedId(null);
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
          onFocus={() => setFocusedId(toast.id)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocusedId(null);
          }}
        >
          <span>{toast.text}</span>
          {toast.undoable && (
            <button
              type="button"
              onClick={() => {
                clearToast();
                void (toast.onUndo ? toast.onUndo() : undoLast());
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
