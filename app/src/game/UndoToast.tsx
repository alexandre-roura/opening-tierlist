import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useUi } from "../state/ui";
import { undoLast, undoWithFeedback } from "./commands";
import styles from "./UndoToast.module.css";

export { LONG_TOAST_MS } from "../state/ui";
export { UNDO_FAILED } from "./commands";

export const TOAST_MS = 3500;

/** The element shown in fullscreen, if any: only its subtree is visible then. */
function useFullscreenElement(): Element | null {
  const [el, setEl] = useState<Element | null>(() => document.fullscreenElement ?? null);
  useEffect(() => {
    const sync = () => setEl(document.fullscreenElement ?? null);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  return el;
}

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
  const fullscreen = useFullscreenElement();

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

  const region = (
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
                undoWithFeedback(toast.onUndo ?? undoLast);
              }}
            >
              Annuler
            </button>
          )}
        </div>
      )}
    </div>
  );
  // In fullscreen, only the fullscreen element is drawn: the toast (and its Annuler) moves inside it.
  return fullscreen ? createPortal(region, fullscreen) : region;
}
