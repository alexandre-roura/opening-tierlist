import { type CSSProperties, type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import type { Placement } from "../db/db";
import type { TierDef } from "../domain/tiers";
import { useUi } from "../state/ui";
import buttons from "../ui/buttons.module.css";
import styles from "./DuelButton.module.css";

type Props = { tiers: readonly TierDef[]; placements: readonly Placement[] };

/**
 * « Duel », by the board's heading: a small menu of the tiers that can be put in order (two openings or more). Not
 * shown without one, nor while the tiers are being edited.
 */
export function DuelButton({ tiers, placements }: Props) {
  const editing = useUi((s) => s.editingTiers);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const count = new Map<string, number>();
  for (const p of placements) count.set(p.tier, (count.get(p.tier) ?? 0) + 1);
  const ready = tiers.filter((t) => (count.get(t.id) ?? 0) >= 2);
  const shown = !editing && ready.length > 0;
  if (open && !shown) setOpen(false);

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    const outside = (e: Event) => {
      if (!root.current?.contains(e.target as Node | null)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [open]);

  if (!shown) return null;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const items = [...e.currentTarget.querySelectorAll<HTMLElement>("[role=menuitem]")];
    const i = items.indexOf(document.activeElement as HTMLElement);
    const to: Record<string, number> = {
      ArrowRight: i + 1,
      ArrowDown: i + 1,
      ArrowLeft: i - 1,
      ArrowUp: i - 1,
      Home: 0,
      End: -1,
    };
    if (e.key in to) {
      e.preventDefault();
      items.at((to[e.key] as number) % items.length)?.focus();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      button.current?.focus();
    } else if (e.key === "Tab") {
      // Back on the button, then the browser moves the focus on from there (not prevented).
      setOpen(false);
      button.current?.focus();
    }
  };

  return (
    <div ref={root} className={styles.root}>
      <button
        ref={button}
        type="button"
        className={buttons.tool}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(!open)}
      >
        Duel
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          tabIndex={-1}
          aria-label="Tier à ordonner"
          className={styles.menu}
          onKeyDown={onKeyDown}
        >
          {ready.map((t) => (
            <button
              key={t.id}
              type="button"
              role="menuitem"
              tabIndex={-1}
              className={styles.tier}
              style={{ "--c": `var(--tier-${t.color})` } as CSSProperties}
              onClick={() => {
                setOpen(false);
                // The duels give the focus back to what had it.
                button.current?.focus();
                useUi.setState({ duel: t.id });
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
