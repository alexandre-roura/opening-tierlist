import {
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import type { Theme } from "../catalog/types";
import { type Placement, REPORT_TYPES } from "../db/db";
import { useFlags, useReportsOf } from "../db/hooks";
import type { Tier, TierDef } from "../domain/tiers";
import { RatingPanel } from "../rating/RatingPanel";
import { REPORT_LABELS } from "../reports/labels";
import { report } from "../reports/ReportButton";
import { useUi } from "../state/ui";
import { inScreen } from "../ui/inScreen";
import { CLIENT_ID } from "../youtubeMusic/auth";
import { PlaylistDialog } from "../youtubeMusic/PlaylistDialog";
import { useBookmarked } from "../youtubeMusic/store";
import { bookmark } from "../youtubeMusic/VideoActions";
import { moveTile, removeRanked, toggleReview } from "./commands";
import styles from "./TileMenu.module.css";

const tileOf = (id: string) =>
  document.querySelector<HTMLElement>(`[data-tiles] [data-theme-id="${CSS.escape(id)}"]`);
const cardOf = () => document.querySelector<HTMLElement>("[data-drag-handle]")?.parentElement ?? null;
const close = () => useUi.setState({ tileMenu: null });

/** One key per opening of the menu: asked for again at the same place while its notes leave, it is a new one. */
const opened = new WeakMap<object, number>();
let count = 0;
const keyOf = (at: object) => {
  if (!opened.has(at)) opened.set(at, ++count);
  return opened.get(at);
};

type HostProps = {
  tiers: readonly TierDef[];
  placements: readonly Placement[];
  byId: Map<string, Theme>;
  onReplay?: (themeId: string) => void;
  /** The opening in the player's card, and the one being replayed there. */
  shownId: string | null;
  replayId: string | null;
  /** Ranks the opening in the card, or moves it when it is replayed. */
  onRank: (tier: Tier) => void;
  /** The file playing in the card. */
  source: () => string | undefined;
};

/** The menu of the tile, or of the player's card, that asked for one (right click, long press, Shift+F10). */
export function TileMenuHost({
  tiers,
  placements,
  byId,
  onReplay,
  shownId,
  replayId,
  onRank,
  source,
}: HostProps) {
  const at = useUi((s) => s.tileMenu);
  const placement = at ? placements.find((p) => p.themeId === at.themeId) : undefined;
  const gone = at !== null && (at.card ? at.themeId !== shownId : !placement);

  // Its tile is gone (removed, or undone in another tab), or the card went on to another opening.
  useEffect(() => {
    if (gone) close();
  }, [gone]);
  useEffect(() => close, []);

  // The tile had the focus: it gets it back once closed, and again if its move to another row took it away.
  const last = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (at) last.current = at.card ? null : at.themeId;
    else if (last.current !== null && placements.length > 0) {
      const lost = document.activeElement === null || document.activeElement === document.body;
      if (lost) tileOf(last.current)?.focus({ preventScroll: true });
    }
  }, [at, placements]);
  // Any press afterwards ends that.
  useEffect(() => {
    const forget = () => {
      if (!useUi.getState().tileMenu) last.current = null;
    };
    document.addEventListener("pointerdown", forget, true);
    document.addEventListener("keydown", forget, true);
    return () => {
      document.removeEventListener("pointerdown", forget, true);
      document.removeEventListener("keydown", forget, true);
    };
  }, []);

  if (!at || gone) return null;
  const theme = byId.get(at.themeId);
  const song = theme?.song.title ?? placement?.snapshot.song ?? at.themeId;
  return createPortal(
    <TileMenu
      key={keyOf(at)}
      x={at.x}
      y={at.y}
      id={at.themeId}
      song={song}
      card={at.card ? { onRank, source } : undefined}
      placement={placement}
      theme={theme}
      tiers={tiers}
      row={placements.filter((p) => p.tier === placement?.tier)}
      // Already on screen: nothing to replay.
      onReplay={at.themeId === replayId ? undefined : onReplay}
    />,
    // In fullscreen, whatever is outside of the video is seen but cannot be clicked.
    document.fullscreenElement ?? document.body,
  );
}

type Props = {
  x: number;
  y: number;
  id: string;
  song: string;
  /** On the player's card: what its own buttons do (play, rate) is left out, and so is what needs the board. */
  card?: { onRank: (tier: Tier) => void; source: () => string | undefined };
  /** Undefined when not ranked yet (the card only). */
  placement?: Placement;
  /** Undefined once out of the catalogue: it can still be moved or removed. */
  theme?: Theme;
  tiers: readonly TierDef[];
  /** The openings of its tier, in order. */
  row: readonly Placement[];
  onReplay?: (themeId: string) => void;
};

function TileMenu({ x, y, id, song, card, placement, theme, tiers, row, onReplay }: Props) {
  const [view, setView] = useState<"menu" | "report" | "notes" | "playlist">("menu");
  /** The notes play their way out. */
  const [leaving, setLeaving] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(card ? cardOf() : tileOf(id));
  const fromReport = useRef(false);
  const notesId = useId();
  const flagged = useFlags()?.has(id) ?? false;
  const marked = !!useBookmarked(id);
  const reported = new Set((useReportsOf(id) ?? []).map((r) => r.type));
  const tier = tiers.find((t) => t.id === placement?.tier);
  const index = row.findIndex((p) => p.themeId === id);
  const rankIn = (to: Tier) => {
    // In the card, its own tier confirms an opening « à revoir ».
    if (card) card.onRank(to);
    else if (to !== placement?.tier) return moveTile(id, to, Number.MAX_SAFE_INTEGER);
  };
  const listing = view === "menu" || view === "report";

  // In the top layer, where it was asked for, kept inside the screen.
  useLayoutEffect(() => {
    const el = menu.current;
    if (!el || !listing) return;
    if (typeof el.showPopover === "function" && el.popover !== "manual") {
      el.popover = "manual";
      el.showPopover();
    }
    Object.assign(el.style, inScreen(el, x, y));
    // Back from the reports: on « Signaler ». Else on the tile's own tier, or the first report.
    const at =
      fromReport.current && view === "menu" ? "[data-report]" : '[role="menuitemradio"][aria-checked="true"]';
    fromReport.current = view === "report";
    // Not ranked yet: on the menu itself, no tier looks chosen.
    const first = view === "report" ? el.querySelector("button") : el;
    (el.querySelector<HTMLElement>(at) ?? first)?.focus({ preventScroll: true });
  }, [x, y, listing, view]);

  useEffect(() => {
    if (!listing) return;
    const onDown = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node | null)) close();
    };
    // The event of a scroll that ended before it opened may still come.
    const start = scrollY;
    const onScroll = () => {
      if (scrollY !== start) close();
    };
    document.addEventListener("pointerdown", onDown, true);
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      removeEventListener("scroll", onScroll);
      removeEventListener("resize", close);
    };
  }, [listing]);

  const back = () => {
    opener.current?.focus({ preventScroll: true });
    close();
  };
  /** An action that ends the menu. */
  const run = (action: () => unknown) => () => {
    back();
    Promise.resolve(action()).catch(console.error);
  };

  if (view === "notes") {
    return (
      <RatingPanel
        id={notesId}
        themeId={id}
        title={song}
        tiers={tiers}
        opener={opener}
        leaving={leaving}
        onClose={() => setLeaving(true)}
        onGone={close}
        onRank={(to) => void rankIn(to)?.catch(console.error)}
      />
    );
  }
  if (view === "playlist") return theme ? <PlaylistDialog theme={theme} open onClose={back} /> : null;

  const onKeyDown = (e: KeyboardEvent) => {
    const items = [...(menu.current?.querySelectorAll<HTMLElement>("button") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    const strip = [...(menu.current?.querySelectorAll<HTMLElement>("[role=menuitemradio]") ?? [])];
    const j = strip.indexOf(document.activeElement as HTMLElement);
    const move = (list: HTMLElement[], to: number) => list[(to + list.length) % list.length]?.focus();
    // The tiers sit side by side: ← → go through them, ↑ ↓ step over them.
    if (e.key === "ArrowDown") move(items, j === -1 ? i + 1 : strip.length);
    else if (e.key === "ArrowUp") move(items, j === -1 ? i - 1 : -1);
    else if (e.key === "ArrowRight" && j !== -1) move(strip, j + 1);
    else if (e.key === "ArrowLeft" && j !== -1) move(strip, j - 1);
    else if (e.key === "Home") move(items, 0);
    else if (e.key === "End") move(items, -1);
    else if (view === "report" && (e.key === "Escape" || e.key === "ArrowLeft")) setView("menu");
    else if (e.key === "Escape" || e.key === "Tab") back();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const item = (label: string, action: () => void, disabled = false, icon?: ReactNode) => (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      className={styles.item}
      aria-disabled={disabled || undefined}
      data-report={icon ? "" : undefined}
      onClick={disabled ? undefined : action}
    >
      {label}
      {icon}
    </button>
  );
  const check = (label: string, on: boolean, action: () => void) => (
    <button
      key={label}
      type="button"
      role="menuitemcheckbox"
      aria-checked={on}
      tabIndex={-1}
      className={styles.item}
      onClick={action}
    >
      {label}
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {on && <path d="M5 12.5l4.5 4.5L19 7.5" />}
      </svg>
    </button>
  );

  return (
    <div
      ref={menu}
      role="menu"
      tabIndex={-1}
      aria-label={view === "report" ? `Signaler « ${song} »` : `« ${song} »`}
      className={styles.menu}
      data-fullscreen={document.fullscreenElement ? "" : undefined}
      onKeyDown={onKeyDown}
      onContextMenu={(e) => e.preventDefault()}
    >
      {view === "report" ? (
        REPORT_TYPES.map((type) =>
          check(
            REPORT_LABELS[type].choice,
            reported.has(type),
            run(() => report(id, type, card?.source())),
          ),
        )
      ) : (
        <>
          {/* biome-ignore lint/a11y/useSemanticElements: a group of a menu, not a form */}
          <div className={styles.tiers} role="group" aria-label={placement ? "Déplacer" : "Classer"}>
            {tiers.map((t) => (
              <button
                key={t.id}
                type="button"
                role="menuitemradio"
                aria-checked={t.id === placement?.tier}
                aria-label={`${placement ? "Déplacer" : "Classer"} en ${t.label}`}
                tabIndex={-1}
                className={styles.tier}
                style={{ "--c": `var(--tier-${t.color})` } as CSSProperties}
                onClick={run(() => rankIn(t.id))}
              >
                {t.label}
              </button>
            ))}
          </div>
          {theme && (
            <div className={styles.group}>
              {!card &&
                onReplay &&
                item(
                  "Réécouter",
                  run(() => onReplay(id)),
                )}
              {!card && item("Noter", () => setView("notes"))}
              {check(
                "À revoir",
                flagged,
                run(() => toggleReview(id)),
              )}
            </div>
          )}
          {!card && placement && row.length > 1 && (
            <div className={styles.group}>
              {/* These two stay open: several places in a row. */}
              {item(
                "Monter d'une place",
                () => void moveTile(id, placement.tier, index - 1).catch(console.error),
                index <= 0,
              )}
              {item(
                "Descendre d'une place",
                () => void moveTile(id, placement.tier, index + 1).catch(console.error),
                index >= row.length - 1,
              )}
              {tier &&
                item(
                  `Duels du tier ${tier.label}`,
                  run(() => useUi.setState({ duel: tier.id })),
                )}
            </div>
          )}
          {theme && (
            <div className={styles.group}>
              {check(
                "Signet",
                marked,
                run(() => bookmark(id)),
              )}
              {CLIENT_ID && item("Ajouter à une playlist", () => setView("playlist"))}
              {item(
                "Signaler",
                () => setView("report"),
                false,
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 5l7 7-7 7" />
                </svg>,
              )}
            </div>
          )}
          {placement && (
            <div className={styles.group}>
              {item("Retirer du classement", () => {
                // Its neighbour takes the focus.
                // In the card, it stays there.
                const tile = card ? null : opener.current;
                const next = (tile?.nextElementSibling ?? tile?.previousElementSibling) as HTMLElement | null;
                close();
                (card ? opener.current : next)?.focus({ preventScroll: true });
                removeRanked(id).catch(console.error);
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
