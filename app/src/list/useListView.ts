import { useLayoutEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import { DEFAULT_FILTERS, type Filters } from "./filter";

/** What « back » puts back: the filters, the scroll and the row that had the focus. */
export type ListView = { filters: Filters; scroll: number; row: string | null };

const storageKey = (entry: string) => `liste:${entry}`;

export function readView(entry: string): ListView | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(storageKey(entry)) ?? "null") as Partial<ListView> | null;
    if (!v) return null;
    return { filters: { ...DEFAULT_FILTERS, ...v.filters }, scroll: v.scroll ?? 0, row: v.row ?? null };
  } catch {
    return null;
  }
}

function saveView(entry: string, view: ListView): void {
  try {
    sessionStorage.setItem(storageKey(entry), JSON.stringify(view));
  } catch {
    // Storage full or blocked: « back » opens the list from the top.
  }
}

const focusedRow = () =>
  document.activeElement?.closest("[data-theme-id]")?.getAttribute("data-theme-id") ?? null;

/**
 * The filters of the list, kept with the scroll per history entry: « back » and a reload find the list as it was,
 * the menu opens a new one. `ready`: the rows are final, the scroll can be put back. Set `leaving` when a row opens
 * the game: that page then starts at its top.
 */
export function useListView(ready: boolean) {
  const { key } = useLocation();
  const [saved] = useState(() => readView(key));
  const [filters, setFilters] = useState<Filters>(saved?.filters ?? DEFAULT_FILTERS);
  const pending = useRef(saved);
  const leaving = useRef(false);
  const latest = useRef({ key, filters });
  useLayoutEffect(() => {
    latest.current = { key, filters };
  });

  useLayoutEffect(() => {
    const view = pending.current;
    if (!ready || !view) return;
    pending.current = null;
    window.scrollTo(0, view.scroll);
    if (view.row) {
      const row = document.querySelector<HTMLElement>(`[data-theme-id="${CSS.escape(view.row)}"] button`);
      row?.focus({ preventScroll: true });
    }
  }, [ready]);

  useLayoutEffect(() => {
    const save = () => {
      const { key: entry, filters: f } = latest.current;
      // Left before the scroll was put back: what was saved still holds.
      const { scroll, row } = pending.current ?? { scroll: window.scrollY, row: focusedRow() };
      saveView(entry, { filters: f, scroll, row });
    };
    window.addEventListener("pagehide", save);
    return () => {
      window.removeEventListener("pagehide", save);
      save();
      if (leaving.current) window.scrollTo(0, 0);
    };
  }, []);

  return { filters, setFilters, leaving };
}
