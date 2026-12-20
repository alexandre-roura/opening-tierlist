import { useEffect, useLayoutEffect, useRef } from "react";
import { type Tier, type TierDef, tierFromKey } from "../domain/tiers";
import { useUi } from "../state/ui";

export type ShortcutHandlers = {
  onRank(tier: Tier): void;
  onToggle(): void;
  onMode(): void;
  onIntro(): void;
  onSkip(): void;
  onUndo(): void;
  onRedo?(): void;
  /** R on a focused tile: replay that opening. */
  onReplay?(themeId: string): void;
  /** Escape: back to the game from a replay (or closes the ratings first: the page decides). */
  onBack?(): void;
  /** N: opens or closes the notes. */
  onRate?(): void;
  /** M: mutes, or gives the sound back. */
  onMute?(): void;
  /** J and L: 5 s back or forward. */
  onJump?(side: "left" | "right"): void;
  /** ↑ and ↓: one step of volume. False when the player leaves the arrows to the page (it then scrolls). */
  onVolume?(dir: 1 | -1): boolean;
  /** V: marks the opening on screen « à revoir », or takes the mark off. */
  onFlag?(): void;
  /** /: search among the ranked openings. */
  onFind?(): void;
};

// Widgets that own their keys: text fields, the seek bar, the tier colour picker, an open menu (arrows, Space, Enter),
// the search.
const TYPING =
  "input, textarea, select, [contenteditable=''], [contenteditable='true'], [role=slider], [role=radiogroup], [role=menu], search";
// The sound and ±5 s keys are narrower: a slider or a radio group has no use for letters, nor the seek bar for ↑ ↓.
const OWNS_LETTERS =
  "input:not([type=range]), textarea, select, [contenteditable=''], [contenteditable='true'], [role=menu], search, dialog";
const OWNS_UP_DOWN = `${OWNS_LETTERS}, [role=radiogroup]`;
// Space/Enter activate buttons and start dnd-kit keyboard drags ([aria-roledescription]) — but only when the
// focus came from the keyboard. Focus left by a mouse click (tier letter, card) must not swallow Space.
const OWNS_SPACE = "button, a[href], [role=button], [aria-roledescription]";

// The notes: digits and letters typed there never rank, → never skips.
const NOTES = "[data-notes]";

/** Like :focus-visible (which jsdom lacks): true after Tab, false after any pointer press. */
let keyboardFocus = false;

/**
 * Global keyboard shortcuts: 1–9 rank in the tier at that position, a letter in the tier with that one-letter
 * label (see tierFromKey), Space play/pause, I intro, F clip/full, N ratings, V « à revoir », / search, → skip,
 * Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z or Ctrl+Y redo, R on a focused tile replay it, Escape back from a replay, M mute,
 * J / L ±5 s, ↑ / ↓ volume. In the notes, ranking, skipping, search and replay keys are off. So they are while the
 * tiers are being edited (Escape then leaves the edit mode, and ↑ / ↓ scroll the page).
 */
export function useShortcuts(handlers: ShortcutHandlers, tiers: readonly TierDef[]): void {
  const ref = useRef(handlers);
  const tiersRef = useRef(tiers);
  useLayoutEffect(() => {
    ref.current = handlers;
    tiersRef.current = tiers;
  });

  useEffect(() => {
    let swallowSpaceUp = false;
    // A held ↑ or ↓ stays what it was at the press: a page scrolled back up to the player never turns the sound up.
    let volumeHeld = false;
    const onPlayerKey = (e: KeyboardEvent, target: Element | null): boolean => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return false;
      const h = ref.current;
      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        if (e.repeat && !volumeHeld) return true;
        volumeHeld =
          !useUi.getState().editingTiers &&
          !target?.closest(OWNS_UP_DOWN) &&
          (h.onVolume?.(e.key === "ArrowUp" ? 1 : -1) ?? false);
        if (volumeHeld) e.preventDefault();
        return true;
      }
      const key = e.key.toLowerCase();
      if ((key !== "m" && key !== "j" && key !== "l") || target?.closest(OWNS_LETTERS)) return false;
      e.preventDefault();
      if (e.repeat) return true;
      if (key === "m") h.onMute?.();
      else h.onJump?.(key === "j" ? "left" : "right");
      return true;
    };
    const onPointer = () => {
      keyboardFocus = false;
    };
    // Capture phase: runs before React's root listener, so we can keep Space from dnd-kit's activator.
    const onKeyDown = (e: KeyboardEvent) => {
      // A Space keyup that never came (focus left the window, or another key in between) must not linger.
      swallowSpaceUp = false;
      if (e.key === "Tab") keyboardFocus = true;
      const h = ref.current;
      const target = e.target instanceof Element ? e.target : null;
      // The duels, over the game, have keys of their own.
      if (e.defaultPrevented || useUi.getState().duel !== null) return;
      if (!useUi.getState().drag && onPlayerKey(e, target)) return;
      if (target?.closest(TYPING)) return;
      if (useUi.getState().drag) return;

      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "z") {
        e.preventDefault();
        // A held Ctrl+Z auto-repeats: one undo per press, not the whole history.
        if (!e.repeat) h.onUndo();
        return;
      }
      const key = e.key.toLowerCase();
      const redo =
        (key === "z" && e.shiftKey && (e.metaKey || e.ctrlKey)) ||
        (key === "y" && e.ctrlKey && !e.metaKey && !e.shiftKey);
      if (redo && !e.altKey) {
        e.preventDefault();
        if (!e.repeat) h.onRedo?.();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === " ") {
        const owner = target?.closest(OWNS_SPACE);
        if (owner && keyboardFocus) return;
        e.preventDefault();
        if (owner) {
          e.stopPropagation();
          swallowSpaceUp = true;
        }
        // A held Space auto-repeats: one toggle per press.
        if (!e.repeat) h.onToggle();
        return;
      }
      const editing = useUi.getState().editingTiers;
      const inNotes = target?.closest(NOTES) != null;
      if (e.key === "ArrowRight") {
        if (editing || inNotes) return;
        e.preventDefault();
        if (!e.repeat) h.onSkip();
        return;
      }
      if (e.key === "Escape") {
        if (!editing) h.onBack?.();
        return;
      }
      if (e.repeat) return;
      if (e.key === "f" || e.key === "F") {
        h.onMode();
        return;
      }
      if (e.key === "i" || e.key === "I") {
        h.onIntro();
        return;
      }
      if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        h.onRate?.();
        return;
      }
      if (e.key === "v" || e.key === "V") {
        h.onFlag?.();
        return;
      }
      if (editing || inNotes) return;
      // By character: Maj+: on AZERTY. Kept from Firefox's own quick find.
      if (e.key === "/") {
        e.preventDefault();
        h.onFind?.();
        return;
      }
      if (e.key === "r" || e.key === "R") {
        const id = target?.closest("[data-theme-id]")?.getAttribute("data-theme-id");
        if (id) {
          e.preventDefault();
          h.onReplay?.(id);
        }
        return;
      }
      // Digits by physical key: on AZERTY the top row types & é " … without Shift.
      // Printable keys only: NumLock-off numpad keys send End, ArrowDown… and must not rank.
      const digit = e.key.length === 1 ? /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1] : undefined;
      const tier = tierFromKey(digit ?? e.key, tiersRef.current);
      if (tier) {
        e.preventDefault();
        h.onRank(tier);
      }
    };
    // A button activates on Space keyup: cancel it when the keydown was ours.
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key !== " " || !swallowSpaceUp) return;
      swallowSpaceUp = false;
      e.preventDefault();
      e.stopPropagation();
    };
    const onBlur = () => {
      swallowSpaceUp = false;
    };
    window.addEventListener("blur", onBlur);
    window.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("mousedown", onPointer, true);
    window.addEventListener("touchstart", onPointer, true);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    return () => {
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("mousedown", onPointer, true);
      window.removeEventListener("touchstart", onPointer, true);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
    };
  }, []);
}
