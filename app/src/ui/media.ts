import { useCallback, useSyncExternalStore } from "react";

const matches = (query: string) =>
  typeof window.matchMedia === "function" && window.matchMedia(query).matches;

/** The user asks for less motion. */
export const reducedMotion = (): boolean => matches("(prefers-reduced-motion: reduce)");

/** The phone layout (the 860px breakpoint of the styles). */
export const PHONE = "(max-width: 860px)";

/** Whether a media query matches, live. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (typeof window.matchMedia !== "function") return () => {};
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => matches(query));
}
