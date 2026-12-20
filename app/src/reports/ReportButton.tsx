import { type KeyboardEvent, type SyntheticEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { REPORT_TYPES, type ReportType } from "../db/db";
import { useReportsOf } from "../db/hooks";
import { toggleReport } from "../db/reports";
import { useUi } from "../state/ui";
import media from "../youtubeMusic/VideoActions.module.css";
import { REPORT_LABELS } from "./labels";
import styles from "./ReportButton.module.css";

const TOAST_MS = 4000;
/** Écart entre le bouton et le menu, et marge gardée en bas de l'écran (px). */
const GAP = 5;
const EDGE = 8;

type Props = {
  themeId: string;
  /** Le fichier qui joue, lu au moment du choix. */
  source: () => string | undefined;
  /** Le menu est ouvert : les contrôles de la vidéo restent affichés. */
  onHold?: (open: boolean) => void;
  fullscreen?: boolean;
};

export async function report(themeId: string, type: ReportType, source?: string): Promise<void> {
  const { on, undo } = await toggleReport(themeId, type, source);
  useUi.getState().showActionToast(on ? REPORT_LABELS[type].done : "Signalement retiré", undo, TOAST_MS);
}

/**
 * « Signaler », sur la vidéo : un triangle qui ouvre un menu de trois choix. Choisir signale et referme ; choisir
 * un type déjà signalé (coché) le retire. Le triangle est plein quand l'opening porte un signalement.
 */
export function ReportButton({ themeId, source, onHold, fullscreen = false }: Props) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const reported = new Set((useReportsOf(themeId) ?? []).map((r) => r.type));
  const any = reported.size > 0;

  useEffect(() => {
    onHold?.(open);
    return () => onHold?.(false);
  }, [open, onHold]);

  // Au premier plan (popover) et en position fixe : l'écran du lecteur coupe ce qui dépasse.
  useLayoutEffect(() => {
    const el = menu.current;
    const anchor = button.current?.getBoundingClientRect();
    if (!open || !el || !anchor) return;
    if (typeof el.showPopover === "function") {
      el.popover = "manual";
      el.showPopover();
    }
    el.style.right = `${document.documentElement.clientWidth - anchor.right}px`;
    el.style.top = `${Math.max(EDGE, Math.min(anchor.bottom + GAP, innerHeight - el.offsetHeight - EDGE))}px`;
    el.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node | null;
      if (!menu.current?.contains(t) && !button.current?.contains(t)) close();
    };
    document.addEventListener("pointerdown", onDown, true);
    addEventListener("scroll", close, { passive: true });
    addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      removeEventListener("scroll", close);
      removeEventListener("resize", close);
    };
  }, [open]);

  const closeToButton = () => {
    setOpen(false);
    button.current?.focus({ preventScroll: true });
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const items = [...(menu.current?.querySelectorAll<HTMLElement>("button") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    const go = { ArrowDown: i + 1, ArrowUp: i - 1 + items.length, Home: 0, End: items.length - 1 }[e.key];
    if (go !== undefined) items[go % items.length]?.focus();
    else if (e.key === "Escape") closeToButton();
    else if (e.key === "Tab") return setOpen(false);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  // Ni pause, ni plein écran, ni toucher d'écran depuis le bouton ou le menu.
  const stop = (e: SyntheticEvent) => e.stopPropagation();
  // Entrée et Espace appuient sur le bouton ; sur la carte, ils la saisiraient (dnd-kit).
  const stopPress = (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") e.stopPropagation();
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: ne fait qu'arrêter les gestes destinés à la vidéo
    <div
      className={styles.root}
      data-no-drag
      onPointerDown={stop}
      onClick={stop}
      onDoubleClick={stop}
      onKeyDown={stopPress}
    >
      <button
        ref={button}
        type="button"
        className={fullscreen ? `${media.icon} ${styles.plain}` : media.icon}
        aria-label={any ? "Modifier le signalement" : "Signaler"}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" data-on={any || undefined}>
          <path d="M12 3.5 22 20.5H2z" />
          <path className={styles.mark} d="M12 10v4.5M12 17.5v.01" />
        </svg>
      </button>
      {open && (
        <div
          ref={menu}
          role="menu"
          aria-label="Signaler"
          className={styles.menu}
          data-fullscreen={fullscreen || undefined}
          onKeyDown={onKeyDown}
        >
          {REPORT_TYPES.map((type) => (
            <button
              key={type}
              type="button"
              role="menuitemcheckbox"
              aria-checked={reported.has(type)}
              tabIndex={-1}
              className={styles.item}
              onClick={() => {
                closeToButton();
                report(themeId, type, source()).catch(console.error);
              }}
            >
              {REPORT_LABELS[type].choice}
              <svg viewBox="0 0 24 24" aria-hidden="true">
                {reported.has(type) && <path d="M5 12.5l4.5 4.5L19 7.5" />}
              </svg>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
