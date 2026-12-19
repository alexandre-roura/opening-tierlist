import { type CSSProperties, useEffect, useRef } from "react";
import { Tile } from "../board/Tile";
import type { Theme } from "../catalog/types";
import type { Placement } from "../db/db";
import { mosaicColumns } from "../domain/evening";
import { graphemeCount, type TierDef } from "../domain/tiers";
import buttons from "../ui/buttons.module.css";
import styles from "./ResumeCard.module.css";

type Props = {
  /** The last openings ranked, latest first. */
  recent: readonly Placement[];
  tiers: readonly TierDef[];
  byId: ReadonlyMap<string, Theme>;
  onResume: () => void;
};

/**
 * Before the evening's first opening: the last ones ranked, and the gesture that starts the game (browsers refuse
 * sound without one). Nothing here tells which opening waits.
 */
export function ResumeCard({ recent, tiers, byId, onResume }: Props) {
  const button = useRef<HTMLButtonElement>(null);
  // Space is the page's (useShortcuts); Enter too, unless a link or a button has the focus.
  const resume = useRef(onResume);
  useEffect(() => {
    resume.current = onResume;
  });
  useEffect(() => {
    // Focus left on the menu link that led here: Enter would follow it again.
    if (document.activeElement !== document.body) button.current?.focus({ preventScroll: true });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      if (e.target instanceof Element && e.target.closest("a[href], button")) return;
      resume.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const tierOf = new Map(tiers.map((t) => [t.id, t]));
  const known = recent.flatMap((p) => {
    const tier = tierOf.get(p.tier);
    return tier ? [{ p, tier }] : [];
  });
  const cols = mosaicColumns(known.length);
  const shown = known.slice(0, cols * 2);
  return (
    <article className={styles.card} style={{ "--cols": cols } as CSSProperties} data-resume>
      <div className={styles.frame}>
        <ul className={styles.recent}>
          {shown.map(({ p, tier }) => {
            return (
              <li key={p.themeId}>
                <Tile placement={p} theme={byId.get(p.themeId)} />
                <span
                  className={graphemeCount(tier.label) > 2 ? `${styles.tier} ${styles.long}` : styles.tier}
                  style={{ "--c": `var(--tier-${tier.color})` } as CSSProperties}
                >
                  {tier.label}
                </span>
              </li>
            );
          })}
        </ul>
        <div className={styles.bar}>
          <h1 className={styles.title}>{shown.length > 1 ? "Derniers classés" : "Dernier classé"}</h1>
          <button ref={button} type="button" className={buttons.primary} onClick={onResume}>
            Reprendre
          </button>
        </div>
      </div>
    </article>
  );
}
