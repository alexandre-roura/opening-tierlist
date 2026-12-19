import {
  type CSSProperties,
  type KeyboardEvent,
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import list from "../list/ListPage.module.css";
import buttons from "../ui/buttons.module.css";
import { type Found, findOpenings } from "./find";
import styles from "./QuickFind.module.css";

type ButtonProps = { ref: RefObject<HTMLButtonElement | null>; open: boolean; onToggle: () => void };

/** The magnifier by « Tier list »: the way in without a keyboard. */
export function QuickFindButton({ ref, open, onToggle }: ButtonProps) {
  return (
    <button
      ref={ref}
      type="button"
      className={`${buttons.tool} ${styles.opener}`}
      aria-label="Rechercher"
      title="Rechercher"
      aria-expanded={open}
      aria-keyshortcuts="/"
      // The field takes the focus within the tap itself: iOS opens its keyboard on no other terms.
      onClick={() => flushSync(onToggle)}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM15.2 15.2L20 20" />
      </svg>
    </button>
  );
}

type Props = {
  /** The ranked openings, and only them (see `searchable`). */
  openings: readonly Found[];
  onPick: (themeId: string) => void;
  onClose: () => void;
  /** The magnifier: it toggles the panel on its own, so a press on it is no outside press. */
  opener: RefObject<HTMLElement | null>;
};

/**
 * Search among the ranked openings (`/`): a field, then its results. Enter, a click or a tap replays one, ↑ and ↓
 * change it. Not modal: the video keeps playing. Escape, Fermer, a press or a Tab outside close it.
 */
export function QuickFind({ openings, onPick, onClose, opener }: Props) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const panel = useRef<HTMLElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  /** The focus is being given back: not a Tab out of the panel (StrictMode mounts the effect twice). */
  const leaving = useRef(false);
  const id = useId();
  const optionId = (themeId: string) => `${id}-${themeId}`;

  const found = useMemo(() => findOpenings(openings, query), [openings, query]);
  // The board may change underneath (a placement undone): the choice stays on an existing result.
  const active = Math.min(index, found.length - 1);
  const asked = query.trim() !== "";

  // The focus goes to the field, and back where it was on closing (unless it has already moved on).
  useLayoutEffect(() => {
    const el = panel.current;
    const from = document.activeElement;
    leaving.current = false;
    field.current?.focus({ preventScroll: true });
    return () => {
      leaving.current = true;
      if (el?.contains(document.activeElement) && from instanceof HTMLElement && from.isConnected)
        from.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node | null;
      if (t && (panel.current?.contains(t) || opener.current?.contains(t))) return;
      onClose();
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [onClose, opener]);

  // Phones: the virtual keyboard covers the page without resizing it. The panel fits in what is left to see.
  useLayoutEffect(() => {
    const vv = window.visualViewport;
    const el = panel.current;
    if (!vv || !el) return;
    const follow = () => {
      el.style.setProperty("--seen-top", `${vv.offsetTop}px`);
      el.style.setProperty("--seen-h", `${vv.height}px`);
    };
    follow();
    vv.addEventListener("resize", follow);
    vv.addEventListener("scroll", follow);
    return () => {
      vv.removeEventListener("resize", follow);
      vv.removeEventListener("scroll", follow);
    };
  }, []);

  const choose = (i: number) => {
    const picked = found[i];
    if (!picked) return;
    onClose();
    onPick(picked.theme.id);
  };

  const moveTo = (i: number) => {
    setIndex(i);
    results.current?.children[i]?.scrollIntoView?.({ block: "nearest" });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    // Enter and the arrows pick a conversion in an IME, not a result.
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.target !== field.current) return;
    if (e.key === "Enter") {
      e.preventDefault();
      if (!e.repeat) choose(active);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      if (found.length) moveTo((active + step + found.length) % found.length);
    } else if (e.key === "/" && e.repeat && query === "") {
      // The key that opened the panel, still held down.
      e.preventDefault();
    }
  };

  return (
    <div className={styles.anchor}>
      <search
        ref={panel}
        aria-label="Openings classés"
        className={styles.panel}
        data-own-motion=""
        onKeyDown={onKeyDown}
        // A press on a result or on the panel itself leaves the focus (and the phone's keyboard) in the field.
        onMouseDown={(e) => {
          if (e.target !== field.current) e.preventDefault();
        }}
        onBlur={(e) => {
          if (leaving.current) return;
          const to = e.relatedTarget;
          if (to && !panel.current?.contains(to) && !opener.current?.contains(to)) onClose();
        }}
      >
        <div className={styles.head}>
          <input
            ref={field}
            type="text"
            role="combobox"
            className={styles.field}
            placeholder="Rechercher"
            aria-label="Rechercher un opening classé"
            aria-autocomplete="list"
            aria-expanded={found.length > 0}
            aria-controls={found.length > 0 ? `${id}-results` : undefined}
            aria-activedescendant={found[active] ? optionId(found[active].theme.id) : undefined}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIndex(0);
              results.current?.scrollTo?.({ top: 0 });
            }}
          />
          <button type="button" className={styles.close} aria-label="Fermer" onClick={onClose}>
            <svg
              width="14"
              height="14"
              viewBox="0 0 14 14"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M2 2l10 10M12 2L2 12" />
            </svg>
          </button>
        </div>
        {found.length > 0 && (
          <div
            ref={results}
            id={`${id}-results`}
            role="listbox"
            aria-label="Résultats"
            tabIndex={-1}
            className={styles.results}
          >
            {found.map(({ theme: t, tier }, i) => (
              // biome-ignore lint/a11y/useKeyWithClickEvents: Enter in the field picks the active option
              <div
                key={t.id}
                id={optionId(t.id)}
                role="option"
                aria-selected={i === active}
                tabIndex={-1}
                className={styles.option}
                data-found={t.id}
                onClick={() => choose(i)}
                // A real move only: results scrolled under a still mouse do not take the choice back.
                onPointerMove={(e) => {
                  if (e.pointerType === "mouse" && (e.movementX || e.movementY) && i !== active) setIndex(i);
                }}
              >
                <img className={list.thumb} src={t.thumb} alt="" loading="lazy" />
                <span className={list.main}>
                  <span className={styles.name}>
                    <span className={list.anime}>{t.anime.titleFr ?? t.anime.title}</span>{" "}
                    <span className={list.seq}>{`${t.kind}${t.sequence}`}</span>
                  </span>
                  <span className={list.song}>
                    {[t.song.title, [...new Set(t.song.artists)].join(", ")].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className={list.tier} style={{ "--c": `var(--tier-${tier.color})` } as CSSProperties}>
                  {tier.label}
                </span>
              </div>
            ))}
          </div>
        )}
        <p className={asked && found.length === 0 ? styles.none : list.sr} aria-live="polite">
          {!asked
            ? ""
            : found.length === 0
              ? "Aucun résultat"
              : `${found.length} ${found.length > 1 ? "résultats" : "résultat"}`}
        </p>
      </search>
    </div>
  );
}
