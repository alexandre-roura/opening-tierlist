import { create } from "zustand";
import type { Tier } from "../domain/tiers";
import type { Mode } from "../player/clip";

export type DragInfo = {
  kind: "current" | "tile";
  themeId: string;
  overTier: Tier | null;
  index: number | null;
  /** The card, holding a replayed opening: its tile leaves its place until the drop settles. */
  replayed?: boolean;
};

/** Where the current opening was when a replay started: back to it on `endReplay`. */
export type Resume = {
  mode: Mode;
  time: number;
  /** The opening that was current; the resume only applies if it is still the current one. */
  themeId: string | null;
  positions: Partial<Record<Mode, number>>;
  /** Paused stays paused on return. */
  playing: boolean;
};

/** `onUndo` replaces the game's undo for « Annuler »; `ms` replaces the default duration; `redoable`: « Rétablir ». */
export type Toast = {
  id: number;
  text: string;
  undoable: boolean;
  redoable?: boolean;
  onUndo?: () => Promise<void>;
  ms?: number;
};

type UiState = {
  mode: Mode;
  /** Last position of each version, restored when coming back to it. */
  positions: Partial<Record<Mode, number>>;
  playing: boolean;
  videoError: boolean;
  toast: Toast | null;
  drag: DragInfo | null;
  /** Tile that just landed (arrival animation); cleared after FRESH_MS. */
  freshId: string | null;
  /** « Modifier les tiers »: no drag, no rank (click or key), no skip key while true. */
  editingTiers: boolean;
  /** An already ranked opening replayed in the main player; the current one waits in `resume`. */
  replay: { themeId: string; resume: Resume } | null;
  /**
   * « À revoir » one after the other: the openings still to replay after the one on screen. Null out of it (a single
   * replay, or the game).
   */
  review: readonly string[] | null;
  /** The opening marked « à revoir » during this very replay: moving it keeps that new mark. */
  markedHere: string | null;
  /** Set by `endReplay`, consumed by the player when it loads the current opening back. */
  returning: Resume | null;
  /** « Noter »: the notes of the opening on screen are open. */
  ratingOpen: boolean;
  /** The tier whose duels are on screen, over the game: the keys are theirs. */
  duel: Tier | null;
  /**
   * The opening whose menu is open, and where it was asked for: a tile of the board, or the player's card (`card`).
   * The keys are the menu's.
   */
  tileMenu: { themeId: string; x: number; y: number; card?: boolean } | null;
  /** « Afficher la note »: the opening whose note is shown although some criteria have no score. */
  noteShownFor: string | null;
  setRatingOpen(open: boolean): void;
  setMode(m: Mode): void;
  showToast(text: string, undoable?: boolean): void;
  /** Toast of an undo, with « Rétablir ». */
  showRedoToast(text: string): void;
  /** Undoable toast whose « Annuler » runs `onUndo`, shown `ms` milliseconds. */
  showActionToast(text: string, onUndo: () => Promise<void>, ms: number): void;
  clearToast(): void;
  setDrag(d: DragInfo | null): void;
  markFresh(themeId: string): void;
  setEditingTiers(on: boolean): void;
  /**
   * Replays a ranked opening; the player starts it in the version of the settings. Switching to another one keeps the first resume point. `review`: the marked
   * openings to replay next; without it, this is a single replay.
   */
  startReplay(themeId: string, resume: Resume, review?: readonly string[]): void;
  /**
   * Back to the game. With `restore: false` (the replayed opening is the current one again, after an Undo), the
   * replay just stops: the card keeps playing that opening as it is, nothing is resumed.
   */
  endReplay(opts?: { restore?: boolean }): void;
};

export const FRESH_MS = 350;
/** Heavy actions (wipe, import): their toast stays longer, to change one's mind. */
export const LONG_TOAST_MS = 8000;

let toastCounter = 0;
let freshTimer: ReturnType<typeof setTimeout> | undefined;

export const initialUiState = {
  mode: "clip",
  positions: {},
  playing: false,
  videoError: false,
  toast: null,
  drag: null,
  freshId: null,
  editingTiers: false,
  replay: null,
  review: null,
  markedHere: null,
  returning: null,
  ratingOpen: false,
  duel: null,
  tileMenu: null,
  noteShownFor: null,
} satisfies Partial<UiState>;

export const useUi = create<UiState>((set, get) => ({
  ...initialUiState,
  setMode: (mode) => set({ mode }),
  showToast: (text, undoable = true) => set({ toast: { id: Date.now() + ++toastCounter, text, undoable } }),
  showRedoToast: (text) =>
    set({ toast: { id: Date.now() + ++toastCounter, text, undoable: false, redoable: true } }),
  showActionToast: (text, onUndo, ms) =>
    set({ toast: { id: Date.now() + ++toastCounter, text, undoable: true, onUndo, ms } }),
  clearToast: () => set({ toast: null }),
  setDrag: (drag) => set({ drag }),
  setEditingTiers: (editingTiers) => set({ editingTiers }),
  setRatingOpen: (ratingOpen) => set({ ratingOpen }),
  startReplay: (themeId, resume, review) => {
    const was = get().replay;
    if (was?.themeId === themeId) {
      if (review) set({ review });
      return;
    }
    set({
      replay: { themeId, resume: was?.resume ?? resume },
      review: review ?? null,
      markedHere: null,
    });
  },
  endReplay: ({ restore = true } = {}) => {
    const was = get().replay;
    if (!was) return;
    const over = { replay: null, review: null, markedHere: null };
    if (!restore) set({ ...over, returning: null });
    else set({ ...over, returning: was.resume, mode: was.resume.mode });
  },
  markFresh: (themeId) => {
    clearTimeout(freshTimer);
    set({ freshId: themeId });
    freshTimer = setTimeout(() => {
      if (get().freshId === themeId) set({ freshId: null });
    }, FRESH_MS);
  },
}));
