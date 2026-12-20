import { useLiveQuery } from "dexie-react-hooks";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Placement } from "../db/db";
import { lastActivity } from "../db/evening";
import { isNewEvening, recentlyRanked } from "../domain/evening";
import { useUi } from "../state/ui";

const KEY = "opening-tierlist:evening";

/** The game is on: going to the Liste and back, reloading or opening another tab does not ask to resume again. */
export function markEvening(): void {
  try {
    localStorage.setItem(KEY, String(Date.now()));
  } catch {
    // Storage blocked: the resume screen may come back once more, nothing else.
  }
}

function eveningMark(): number {
  try {
    return Number(localStorage.getItem(KEY)) || 0;
  } catch {
    return 0;
  }
}

type Options = {
  /** The page knows the current opening, the placements and the tiers. */
  ready: boolean;
  /** The visit has a purpose of its own (« Modifier les tiers »): straight to the game. */
  asked: boolean;
  /** Something is left to play. */
  waiting: boolean;
  placements: Placement[] | undefined;
};

/**
 * Whether the game page opens on the resume screen: the first visit of an evening, when something was already
 * ranked. `phase` is null until that is known. A tab left open comes back to it too, when its window gets the focus
 * again and nothing is going on.
 */
export function useEvening({ ready, asked, waiting, placements }: Options) {
  const activity = useLiveQuery(lastActivity);
  const [phase, setPhase] = useState<"resume" | "game" | null>(null);
  const [resumed, setResumed] = useState(false);
  const recent = useMemo(() => recentlyRanked(placements ?? [], activity?.ranked), [placements, activity]);

  const known = ready && activity !== undefined;
  const due = () =>
    waiting &&
    recent.length > 0 &&
    isNewEvening(Date.now(), activity?.at == null ? null : Math.max(activity.at, eveningMark()));
  if (known && phase === null) setPhase(!asked && due() ? "resume" : "game");
  // Wiped or finished in another tab meanwhile: nothing to show, or nothing to resume.
  if (known && phase === "resume" && (!waiting || recent.length === 0)) setPhase("game");

  const now = useRef({ phase, due });
  useEffect(() => {
    now.current = { phase, due };
  });

  useEffect(() => {
    if (phase !== "game") return;
    markEvening();
    const onReturn = () => {
      const ui = useUi.getState();
      const busy =
        ui.playing ||
        ui.replay ||
        ui.editingTiers ||
        ui.drag ||
        ui.duel !== null ||
        document.fullscreenElement;
      if (document.visibilityState !== "visible" || busy || !now.current.due()) return;
      ui.setRatingOpen(false);
      setPhase("resume");
    };
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [phase]);
  useEffect(
    () => () => {
      if (now.current.phase === "game") markEvening();
    },
    [],
  );

  const resume = useCallback(() => {
    setResumed(true);
    setPhase("game");
  }, []);

  return { phase, recent, resume, resumed };
}
