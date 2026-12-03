import { create } from "zustand";
import type { Tier } from "../domain/tiers";
import type { Mode } from "../player/clip";

export type DragInfo = {
  kind: "current" | "tile";
  themeId: string;
  overTier: Tier | null;
  index: number | null;
};

type UiState = {
  mode: Mode;
  /** Last position of each version, restored when coming back to it. */
  positions: Partial<Record<Mode, number>>;
  playing: boolean;
  videoError: boolean;
  toast: { id: number; text: string; undoable: boolean } | null;
  drag: DragInfo | null;
  /** Tile that just landed (arrival animation); cleared after FRESH_MS. */
  freshId: string | null;
  /** « Modifier les tiers »: no drag, no rank (click or key), no skip key while true. */
  editingTiers: boolean;
  setMode(m: Mode): void;
  showToast(text: string, undoable?: boolean): void;
  clearToast(): void;
  setDrag(d: DragInfo | null): void;
  markFresh(themeId: string): void;
  setEditingTiers(on: boolean): void;
};

export const FRESH_MS = 600;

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
} satisfies Partial<UiState>;

export const useUi = create<UiState>((set, get) => ({
  ...initialUiState,
  setMode: (mode) => set({ mode }),
  showToast: (text, undoable = true) => set({ toast: { id: Date.now() + ++toastCounter, text, undoable } }),
  clearToast: () => set({ toast: null }),
  setDrag: (drag) => set({ drag }),
  setEditingTiers: (editingTiers) => set({ editingTiers }),
  markFresh: (themeId) => {
    clearTimeout(freshTimer);
    set({ freshId: themeId });
    freshTimer = setTimeout(() => {
      if (get().freshId === themeId) set({ freshId: null });
    }, FRESH_MS);
  },
}));
