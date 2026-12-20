import { type PointerEvent, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useUi } from "../state/ui";
import { redoWithFeedback, undoLast, undoWithFeedback } from "./commands";
import styles from "./UndoToast.module.css";

export { LONG_TOAST_MS } from "../state/ui";
export { UNDO_FAILED } from "./commands";

export const TOAST_MS = 3500;
/** Glisser le toast sur le côté au-delà de cette distance (px) le ferme ; en deçà, il revient. */
export const SWIPE_CLOSE_PX = 60;
/** « Annuler » et « Rétablir » se remplacent au même endroit : un double appui ne compte qu'une fois (ms). */
export const DOUBLE_PRESS_MS = 400;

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

/** Inverted toast after each rank, move or skip (or a heavier action with its own undo), with « Annuler » ; after an undo, « Rétablir ». The live region stays mounted. */
export function UndoToast() {
  const toast = useUi((s) => s.toast);
  const clearToast = useUi((s) => s.clearToast);
  // Hovered or holding the focus (on « Annuler »): the toast stays; it gets its full duration again once left.
  const [hovered, setHovered] = useState(false);
  // Keyed by toast id: a new toast replaces the focused one without any blur event.
  const [focusedId, setFocusedId] = useState<number | null>(null);
  const focused = toast != null && focusedId === toast.id;
  // Swiped sideways (finger or mouse): follows the pointer, closes past SWIPE_CLOSE_PX, else comes back.
  const [dx, setDx] = useState(0);
  const swipe = useRef<{ id: number; x: number; y: number; on: boolean } | null>(null);
  const pressedAt = useRef(Number.NEGATIVE_INFINITY);
  const held = hovered || focused || dx !== 0;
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
  if (!toast && dx !== 0) setDx(0);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest("button")) return;
    swipe.current = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const s = swipe.current;
    if (!s || s.id !== e.pointerId) return;
    const mx = e.clientX - s.x;
    if (!s.on) {
      if (Math.abs(mx) < 8 || Math.abs(mx) < Math.abs(e.clientY - s.y)) return;
      s.on = true;
      e.currentTarget.setPointerCapture?.(e.pointerId);
    }
    setDx(mx);
  };
  const onPointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    const s = swipe.current;
    if (!s || s.id !== e.pointerId) return;
    swipe.current = null;
    setDx(0);
    if (s.on && e.type === "pointerup" && Math.abs(e.clientX - s.x) > SWIPE_CLOSE_PX) clearToast();
  };

  const region = (
    <div role="status" className={styles.region}>
      {toast && (
        // biome-ignore lint/a11y/noStaticElementInteractions: hover and focus only pause the dismiss timer
        <div
          key={toast.id}
          className={styles.toast}
          data-swiping={dx !== 0 || undefined}
          style={dx ? { translate: `${dx}px 0`, opacity: Math.max(0, 1 - Math.abs(dx) / 160) } : undefined}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          onFocus={() => setFocusedId(toast.id)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocusedId(null);
          }}
        >
          <span>{toast.text}</span>
          {(toast.undoable || toast.redoable) && (
            <button
              type="button"
              onClick={(e) => {
                if (e.timeStamp - pressedAt.current < DOUBLE_PRESS_MS) return;
                pressedAt.current = e.timeStamp;
                clearToast();
                if (toast.redoable) redoWithFeedback();
                else undoWithFeedback(toast.onUndo ?? undoLast);
              }}
            >
              {toast.redoable ? "Rétablir" : "Annuler"}
            </button>
          )}
        </div>
      )}
    </div>
  );
  // In fullscreen, only the fullscreen element is drawn: the toast (and its Annuler) moves inside it.
  return fullscreen ? createPortal(region, fullscreen) : region;
}
