import { type KeyboardEvent, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { TIER_COLORS, type TierColor } from "../domain/tiers";
import styles from "./TierEditor.module.css";

export const COLOR_NAMES: Record<TierColor, string> = {
  red: "rouge",
  orange: "orange",
  yellow: "jaune",
  green: "vert",
  blue: "bleu",
  violet: "violet",
  pink: "rose",
  teal: "turquoise",
  lime: "vert clair",
  grey: "gris",
};

const COLUMNS = 5;
const GAP = 4;

type Props = { color: TierColor; label: string; onPick: (color: TierColor) => void };

/**
 * A tier's colour swatch; it opens a small palette of the ten pastels (a radiogroup). Arrows move, Enter or
 * Space picks; picking, Escape, Tab or a click outside closes it. The palette is portalled to <body> (the
 * board clips its overflow) and placed under the swatch in page coordinates, so it scrolls with the page.
 */
export function TierColorPicker({ color, label, onPick }: Props) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const swatch = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const paletteId = useId();
  const name = `Couleur de ${label}`;

  const close = (refocus: boolean) => {
    setOpen(false);
    setPos(null);
    if (refocus) swatch.current?.focus();
  };

  // Under the swatch, kept inside the viewport; placed again when the window resizes (a phone's address bar).
  const place = useCallback(() => {
    const s = swatch.current?.getBoundingClientRect();
    if (!s) return;
    const width = pop.current?.offsetWidth ?? 0;
    const maxLeft = window.innerWidth - width - GAP * 2;
    setPos({
      left: Math.max(GAP * 2, Math.min(s.left, maxLeft)) + window.scrollX,
      top: s.bottom + GAP + window.scrollY,
    });
  }, []);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  // Once placed, the checked colour takes the focus.
  const placed = pos !== null;
  useEffect(() => {
    if (placed) pop.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  }, [placed]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      const t = e.target as Node | null;
      if (t && (pop.current?.contains(t) || swatch.current?.contains(t))) return;
      setOpen(false);
      setPos(null);
    };
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("resize", place);
    };
  }, [open, place]);

  const pick = (c: TierColor) => {
    close(true);
    if (c !== color) onPick(c);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const radios = [...(pop.current?.querySelectorAll<HTMLButtonElement>("[role=radio]") ?? [])];
    const i = radios.indexOf(document.activeElement as HTMLButtonElement);
    const step: Record<string, number> = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowDown: COLUMNS,
      ArrowUp: -COLUMNS,
    };
    if (e.key in step) {
      e.preventDefault();
      const n = radios.length;
      radios[(((i + (step[e.key] as number)) % n) + n) % n]?.focus();
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      radios[e.key === "Home" ? 0 : radios.length - 1]?.focus();
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const c = TIER_COLORS[i];
      if (c) pick(c);
    } else if (e.key === "Escape") {
      // Escape closes the palette only: it must not also leave the edit mode.
      e.preventDefault();
      e.stopPropagation();
      close(true);
    } else if (e.key === "Tab") {
      // Back on the swatch, then the browser moves the focus on from there (not prevented).
      close(true);
    }
  };

  return (
    <>
      <button
        ref={swatch}
        type="button"
        className={styles.swatch}
        style={{ "--c": `var(--tier-${color})` } as React.CSSProperties}
        aria-label={name}
        aria-expanded={open}
        aria-controls={open ? paletteId : undefined}
        onClick={() => (open ? close(false) : setOpen(true))}
      />
      {open &&
        createPortal(
          <div
            ref={pop}
            id={paletteId}
            role="radiogroup"
            aria-label={name}
            className={styles.palette}
            style={pos ? { left: pos.left, top: pos.top } : { visibility: "hidden" }}
            onKeyDown={onKeyDown}
          >
            {TIER_COLORS.map((c) => (
              // biome-ignore lint/a11y/useSemanticElements: painted swatches; arrows move the focus, Enter/Space pick
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={c === color}
                aria-label={COLOR_NAMES[c]}
                tabIndex={c === color ? 0 : -1}
                className={styles.swatch}
                style={{ "--c": `var(--tier-${c})` } as React.CSSProperties}
                onClick={() => pick(c)}
              >
                {c === color && <span aria-hidden="true">✓</span>}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
