import { useEffect, useLayoutEffect, useRef } from "react";
import { type Tier, tierFromKey } from "../domain/tiers";
import { useUi } from "../state/ui";

export type ShortcutHandlers = {
  onRank(tier: Tier): void;
  onToggle(): void;
  onMode(): void;
  onSkip(): void;
  onUndo(): void;
};

const TYPING = "input, textarea, select, [contenteditable=''], [contenteditable='true'], [role=slider]";
// Space, Enter and arrows belong to buttons and to dnd-kit draggables (keyboard dragging).
const OWNS_KEYS = "button, a[href], [role=button], [aria-roledescription]";

/** Global keyboard shortcuts: 1–5 / S A B C D rank, Space play/pause, F clip/full, → skip, Ctrl/Cmd+Z undo. */
export function useShortcuts(handlers: ShortcutHandlers): void {
  const ref = useRef(handlers);
  useLayoutEffect(() => {
    ref.current = handlers;
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const h = ref.current;
      const target = e.target instanceof Element ? e.target : null;
      if (e.defaultPrevented || target?.closest(TYPING)) return;
      if (useUi.getState().drag) return;

      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "z") {
        e.preventDefault();
        h.onUndo();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === " " || e.key === "ArrowRight") {
        if (target?.closest(OWNS_KEYS)) return;
        e.preventDefault();
        if (e.key === " ") h.onToggle();
        else if (!e.repeat) h.onSkip();
        return;
      }
      if (e.repeat) return;
      if (e.key === "f" || e.key === "F") {
        h.onMode();
        return;
      }
      const tier = tierFromKey(e.key);
      if (tier) {
        e.preventDefault();
        h.onRank(tier);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
