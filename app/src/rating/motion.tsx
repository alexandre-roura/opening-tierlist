import { type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from "react";
import { reducedMotion } from "../ui/media";

/** Leaving is faster than arriving (the entrances are in the style sheets, 0.35s). */
export const LEAVE_MS = 170;

const token = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "ease-out";

/** What `play` returns when there was nothing to play. */
export const still = () => {};

type Options = {
  ms: number;
  /** Holds its first frame this long. */
  delay?: number;
  /** The curve's token: --ease by default. */
  ease?: string;
  /** On its way out: it stays there (the returned function brings it back). */
  gone?: boolean;
  pseudo?: string;
  onDone?: () => void;
};

/**
 * Plays `frames` on `el` (compositor only: transform and opacity) and returns how to cancel it. Under reduced motion
 * only the opacity is kept; without anything to play, `onDone` runs at once.
 */
export function play(
  el: Element | null | undefined,
  frames: Keyframe[],
  { ms, delay = 0, ease = "--ease", gone = false, pseudo, onDone }: Options,
): () => void {
  const reduced = reducedMotion();
  const kept = reduced ? frames.flatMap(({ opacity }) => (opacity == null ? [] : [{ opacity }])) : frames;
  if (!el || typeof el.animate !== "function" || kept.length === 0) {
    onDone?.();
    return still;
  }
  const anim = el.animate(kept, {
    duration: reduced ? Math.min(ms, 200) : ms,
    delay: reduced ? 0 : delay,
    easing: token(ease),
    fill: "both",
    ...(pseudo && { pseudoElement: pseudo }),
  });
  anim.onfinish = () => {
    onDone?.();
    // Arrived: the style sheet says the same. Gone: it holds until React has taken it away.
    if (!gone) anim.cancel();
  };
  return () => {
    anim.onfinish = null;
    anim.cancel();
  };
}

/** A panel that is closing: plays its way out, then `onGone` takes it away. */
export function useLeave(
  ref: RefObject<HTMLElement | null>,
  leaving: boolean,
  onGone: () => void,
  to: Keyframe,
) {
  const last = useRef({ onGone, to });
  last.current = { onGone, to };
  useLayoutEffect(() => {
    if (!leaving) return;
    // No first frame: closed while it was still coming in, it leaves from where it is.
    const to = { opacity: 0, ...last.current.to, ...(reducedMotion() && { opacity: 0 }) };
    return play(ref.current, [to], { ms: LEAVE_MS, gone: true, onDone: () => last.current.onGone() });
  }, [leaving, ref]);
}

/** Its content fades out in place (inert, unseen by screen readers) instead of vanishing when `show` ends. */
export function Linger({
  show,
  className,
  children,
}: {
  show: boolean;
  className?: string | undefined;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const last = useRef(children);
  if (show) last.current = children;
  const [alive, setAlive] = useState(show);
  if (show && !alive) setAlive(true);
  useLayoutEffect(() => {
    if (show) return;
    return play(ref.current, [{ opacity: 1 }, { opacity: 0 }], {
      ms: 120,
      gone: true,
      onDone: () => setAlive(false),
    });
  }, [show]);
  if (!show && !alive) return null;
  return (
    <div ref={ref} className={className} inert={!show} aria-hidden={!show || undefined}>
      {last.current}
    </div>
  );
}
