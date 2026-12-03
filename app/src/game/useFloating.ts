import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";

/**
 * Floating player: true once the card's slot has gone above the top 40 % of the window and out of it. The slot keeps the
 * card's height (`--slot-h`) while it floats, and as long as it stays above, so the page never jumps. While
 * `frozen` (a drag in progress) the answer does not change; `enabled` false (no card) always answers false.
 */
const LINE = 0.4;

export function useFloating(slot: RefObject<HTMLElement | null>, frozen: boolean, enabled: boolean): boolean {
  const [above, setAbove] = useState(false);
  const [shown, setShown] = useState(false);
  const next = enabled && above;
  if (!frozen && shown !== next) setShown(next);
  const shownRef = useRef(shown);
  shownRef.current = shown;
  /** Last height of the slot with the card in the flow. */
  const cardH = useRef(0);

  useEffect(() => {
    const el = slot.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    // Floats once the slot is entirely above the 40 % line AND its top has left the window (a card that
    // still sits whole at the top of a tall window stays in place). Two observers, so that whichever edge
    // crosses last is seen: the bottom crossing the 40 % line, or the top crossing the window top (the
    // slot stops being fully visible). Each callback re-reads the live rect.
    const check = () => {
      const r = el.getBoundingClientRect();
      const isAbove = r.top < 0 && r.bottom <= window.innerHeight * LINE;
      if (isAbove && !shownRef.current) {
        cardH.current = el.offsetHeight;
        el.style.setProperty("--slot-h", `${cardH.current}px`);
      }
      setAbove(isAbove);
    };
    const line = new IntersectionObserver(check, { threshold: 0, rootMargin: `-${LINE * 100}% 0px 0px 0px` });
    const edge = new IntersectionObserver(check, { threshold: [0, 1] });
    line.observe(el);
    edge.observe(el);
    return () => {
      line.disconnect();
      edge.disconnect();
    };
  }, [slot]);

  useLayoutEffect(() => {
    const el = slot.current;
    if (!el) return;
    if (shown) {
      // A card that comes back while scrolled down (undo after an empty queue) floats at once: hold its place.
      if (cardH.current > 0) el.style.setProperty("--slot-h", `${cardH.current}px`);
    } else if (!above) {
      el.style.removeProperty("--slot-h");
      if (enabled) cardH.current = el.offsetHeight;
    }
  }, [shown, above, enabled, slot]);

  useLayoutEffect(() => {
    // The undo toast moves above the floating card where they would overlap (mobile).
    if (shown) document.documentElement.dataset.playerFloating = "";
    else delete document.documentElement.dataset.playerFloating;
  }, [shown]);

  useEffect(() => () => void delete document.documentElement.dataset.playerFloating, []);

  return shown;
}
