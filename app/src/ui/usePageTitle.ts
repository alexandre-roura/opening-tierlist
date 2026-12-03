import { useEffect } from "react";

/** Sets the tab title: "Page · Openings", or "Openings" alone for the home. */
export function usePageTitle(title: string | null) {
  useEffect(() => {
    document.title = title ? `${title} · Openings` : "Openings";
  }, [title]);
}
