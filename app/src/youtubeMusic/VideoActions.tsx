import { type MouseEvent, type PointerEvent, type ReactNode, useEffect, useState } from "react";
import type { Theme } from "../catalog/types";
import { FlagButton } from "../game/FlagButton";
import { useUi } from "../state/ui";
import { usePulse } from "../ui/motion";
import { CLIENT_ID, preloadGis } from "./auth";
import { PlaylistDialog } from "./PlaylistDialog";
import { toggleBookmark, useBookmarked } from "./store";
import styles from "./VideoActions.module.css";

const TOAST_MS = 4000;
// Champs qui gardent leurs touches (même liste que les raccourcis de la partie).
const TYPING =
  "input, textarea, select, [contenteditable=''], [contenteditable='true'], [role=slider], [role=radiogroup], [role=menu]";

export async function bookmark(themeId: string): Promise<void> {
  const on = await toggleBookmark(themeId);
  useUi
    .getState()
    .showActionToast(
      on ? "Signet ajouté" : "Signet retiré",
      () => toggleBookmark(themeId).then(() => {}),
      TOAST_MS,
    );
}

type Props = { theme: Theme; shown: boolean; children?: ReactNode };

/**
 * En haut à droite de la vidéo, comme sur YouTube : Signet, Ajouter à une playlist et À revoir. Visibles au survol, au
 * clavier et quand les contrôles tactiles sont levés (`shown`). Touches Maj+M (signet) et P (playlist). `children` :
 * les commandes plus rares, à gauche.
 */
export function VideoActions({ theme, shown, children }: Props) {
  const [open, setOpen] = useState(false);
  const marked = useBookmarked(theme.id);
  const bookmarkRef = usePulse<HTMLButtonElement>(theme.id, marked);

  useEffect(() => preloadGis(), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest(TYPING) || target?.closest("dialog")) return;
      const key = e.key.toLowerCase();
      if (key === "m" && e.shiftKey) {
        e.preventDefault();
        void bookmark(theme.id);
      } else if (key === "p" && CLIENT_ID) {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [theme.id]);

  // Les boutons ne laissent pas passer leurs gestes à l'écran (pause, double-clic, touchers).
  const stop = {
    onPointerDown: (e: PointerEvent) => e.stopPropagation(),
    onDoubleClick: (e: MouseEvent) => e.stopPropagation(),
  };

  return (
    <>
      <div className={styles.bar} data-shown={shown || undefined}>
        {children}
        <button
          ref={bookmarkRef}
          type="button"
          className={styles.icon}
          aria-label={marked ? "Retirer le signet" : "Mettre en signet"}
          aria-pressed={!!marked}
          aria-keyshortcuts="Shift+M"
          title={marked ? "Retirer le signet (Maj+M)" : "Mettre en signet (Maj+M)"}
          {...stop}
          onClick={(e) => {
            e.stopPropagation();
            void bookmark(theme.id);
          }}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" data-on={marked || undefined}>
            <path d="M6 3h12v18l-6-4-6 4z" />
          </svg>
        </button>
        {CLIENT_ID && (
          <button
            type="button"
            className={styles.icon}
            aria-label="Ajouter à une playlist"
            aria-haspopup="dialog"
            aria-keyshortcuts="P"
            {...stop}
            onClick={(e) => {
              e.stopPropagation();
              setOpen(true);
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 6h11M4 12h11M4 18h7M18 14v8M14 18h8" />
            </svg>
          </button>
        )}
        {/* In the corner: once marked it stays in sight, alone, like the tile's corner. */}
        <FlagButton themeId={theme.id} className={`${styles.icon} ${styles.flag}`} />
      </div>
      {CLIENT_ID && <PlaylistDialog theme={theme} open={open} onClose={() => setOpen(false)} />}
    </>
  );
}
