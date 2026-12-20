import type { CSSProperties } from "react";

/** A triangle cut in two halves, or two bars: the same points, so one turns into the other. */
const SHAPES = {
  play: ["M8 5L13.6 8.56L13.6 15.44L8 19Z", "M13.5 8.5L19 12L19 12L13.5 15.5Z"],
  pause: ["M8 5L11 5L11 19L8 19Z", "M13 5L16 5L16 19L13 19Z"],
} as const;

/** What a press will do. The change is drawn where the browser can (`d` in CSS), immediate elsewhere. */
export function PlayPause({ icon }: { icon: keyof typeof SHAPES }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {SHAPES[icon].map((d, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the two halves, always in this order
        <path key={i} d={d} data-morph="" style={{ d: `path("${d}")` } as CSSProperties} />
      ))}
    </svg>
  );
}
