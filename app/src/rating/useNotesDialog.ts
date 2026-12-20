import { type KeyboardEvent, type RefObject, useEffect, useLayoutEffect, useRef } from "react";

type Options = {
  /** The content is there: the focus may go to the first criterion. */
  ready: boolean;
  /** On its way out: inert, already closed for everyone. */
  leaving: boolean;
  onClose: () => void;
  /** « Noter »: gets the focus back when the notes close with the focus inside, and is no outside press. */
  opener: RefObject<HTMLElement | null>;
  /** The name of the opening, when no player shows it. */
  title?: string;
  /** A press outside closes the notes. */
  closeOutside: boolean;
  /** Changes when the content does (note revealed, next criterion): a focus lost on the way comes back inside. */
  view: unknown;
};

/** What the three layouts of the notes share: focus, Escape and N, a press outside. */
export function useNotesDialog({ ready, leaving, onClose, opener, title, closeOutside, view }: Options) {
  const ref = useRef<HTMLDivElement>(null);
  const focused = useRef(false);

  // Once the stored scores are in, the focus goes to the first criterion (on its chosen score, if any).
  useLayoutEffect(() => {
    if (!ready || leaving || focused.current) return;
    focused.current = true;
    const first = ref.current?.querySelector<HTMLElement>('[role="radio"][tabindex="0"]');
    (first && !first.closest("[inert]") ? first : ref.current)?.focus({ preventScroll: true });
  }, [ready, leaving]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: checked again at each change of view
  useLayoutEffect(() => {
    if (!focused.current || leaving) return;
    const on = document.activeElement;
    if (!on || on === document.body || (ref.current?.contains(on) && on.closest("[inert]")))
      ref.current?.focus({ preventScroll: true });
  }, [view]);

  useLayoutEffect(() => {
    const el = ref.current;
    const giveBack = () => {
      if (el?.contains(document.activeElement)) opener.current?.focus({ preventScroll: true });
    };
    if (leaving) {
      giveBack();
      focused.current = false;
    }
    return giveBack;
  }, [opener, leaving]);

  useEffect(() => {
    if (!closeOutside || leaving) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node | null;
      if (t && (ref.current?.contains(t) || opener.current?.contains(t))) return;
      onClose();
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [onClose, opener, closeOutside, leaving]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape" || e.key === "n" || e.key === "N") {
      e.preventDefault();
      onClose();
    }
  };

  return {
    ref,
    role: "dialog",
    "aria-label": title ? `Notes de « ${title} »` : "Notes",
    tabIndex: -1,
    onKeyDown,
    inert: leaving,
    "aria-hidden": leaving || undefined,
    "data-notes": "",
    "data-no-drag": "",
    "data-own-motion": "",
  } as const;
}
