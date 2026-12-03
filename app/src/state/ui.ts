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
  clipPos: number | null;
  playing: boolean;
  videoError: boolean;
  toast: { id: number; text: string } | null;
  drag: DragInfo | null;
  setMode(m: Mode): void;
  showToast(text: string): void;
  clearToast(): void;
  setDrag(d: DragInfo | null): void;
};

let toastCounter = 0;

export const useUi = create<UiState>((set) => ({
  mode: "clip",
  clipPos: null,
  playing: false,
  videoError: false,
  toast: null,
  drag: null,
  setMode: (mode) => set({ mode }),
  showToast: (text) => set({ toast: { id: Date.now() + ++toastCounter, text } }),
  clearToast: () => set({ toast: null }),
  setDrag: (drag) => set({ drag }),
}));
