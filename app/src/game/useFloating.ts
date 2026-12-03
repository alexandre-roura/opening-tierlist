import { type RefObject, useEffect, useLayoutEffect, useState } from "react";

/**
 * Floating player: true once the card's slot has left the top of the page past 40 % of the window. The slot
 * keeps its height (`--slot-h`) while the card floats, so the page does not jump. While `frozen` (a drag in
 * progress) the answer does not change; `enabled` false (no card) always answers false.
 */
export function useFloating(slot: RefObject<HTMLElement | null>, frozen: boolean, enabled: boolean): boolean {
  const [above, setAbove] = useState(false);
  const [shown, setShown] = useState(false);
  const next = enabled && above;
  if (!frozen && shown !== next) setShown(next);

  useEffect(() => {
    const el = slot.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        const isAbove = !entry.isIntersecting && entry.boundingClientRect.top < 0;
        // Measured while the card is still in the flow (or already held at this height).
        if (isAbove) el.style.setProperty("--slot-h", `${el.offsetHeight}px`);
        setAbove(isAbove);
      },
      { threshold: 0, rootMargin: "-40% 0px 0px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [slot]);

  useLayoutEffect(() => {
    const el = slot.current;
    if (!shown) el?.style.removeProperty("--slot-h");
    // The undo toast moves above the floating card where they would overlap (mobile).
    if (shown) document.documentElement.dataset.playerFloating = "";
    else delete document.documentElement.dataset.playerFloating;
  }, [shown, slot]);

  useEffect(() => () => void delete document.documentElement.dataset.playerFloating, []);

  return shown;
}
