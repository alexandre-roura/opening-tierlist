import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Board } from "../board/Board";
import type { Theme } from "../catalog/types";
import type { Placement } from "../db/db";
import type { DuelSession } from "../db/duels";
import {
  choose,
  type DuelState,
  duelOf,
  orderOf,
  progress,
  settle,
  startDuel,
  undoChoice,
} from "../domain/duel";
import type { TierDef } from "../domain/tiers";
import type { Mode } from "../player/clip";
import { leave, open, save } from "./commands";
import { DuelCard, type DuelCardControls, type Side } from "./DuelCard";
import styles from "./DuelView.module.css";

/** How long the choice stays on screen (the cards that go have left by then) before the next duel. */
export const PICK_MS = 750;

type Props = {
  tier: TierDef;
  placements: readonly Placement[];
  byId: Map<string, Theme>;
  clipLen: number;
  startMode: Mode;
  volume: number;
  onClose: () => void;
};

/** The side to listen to first: the one that just changed (the left one when both did). */
function freshSide(before: DuelState | null, after: DuelState): Side {
  const a = before && duelOf(before);
  const b = duelOf(after);
  return a && b && a.left === b.left && a.right !== b.right ? "right" : "left";
}

/**
 * The duels of a tier, over the whole screen (a modal <dialog>): two openings, one choice, until the tier is in
 * order. Each choice is stored at once; the order goes to the tier at the end, or on leaving.
 */
export function DuelView({ tier, placements, byId, clipLen, startMode, volume, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<DuelState | null>(null);
  const [active, setActive] = useState<Side>("left");
  const [picked, setPicked] = useState<Side | null>(null);
  /** The openings of the next duel, known as soon as the choice is made: the others leave the table. */
  const [staying, setStaying] = useState<{ left: string; right: string } | null>(null);
  const session = useRef<DuelSession | null>(null);
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const left = useRef<DuelCardControls>(null);
  const right = useRef<DuelCardControls>(null);
  // Read when the view goes away, whatever made it go (Retour, Escape, the browser's back button).
  const live = useRef({ tier, onClose });
  live.current = { tier, onClose };
  // An opening moved meanwhile (another tab) keeps its name here.
  const known = useRef(new Map<string, Placement>());
  for (const p of placements) known.current.set(p.themeId, p);

  // Closed before its node goes away: the browser then gives the focus back to the menu's button.
  useLayoutEffect(() => {
    const el = dialog.current;
    if (!el) return;
    el.showModal();
    el.focus();
    return () => el.close();
  }, []);

  useEffect(() => {
    let alive = true;
    open(live.current.tier)
      .then((opened) => {
        if (!alive) return;
        if (!opened) return live.current.onClose();
        session.current = opened.session;
        setState(opened.state);
      })
      .catch((e: unknown) => {
        console.error(e);
        if (alive) live.current.onClose();
      });
    return () => {
      alive = false;
      clearTimeout(pending.current);
      if (session.current) leave(live.current.tier, session.current).catch(console.error);
      session.current = null;
    };
  }, []);

  const show = (next: DuelState) => {
    setActive(freshSide(state, next));
    setPicked(null);
    setState(next);
  };

  const store = (next: DuelState, done: boolean) => {
    if (session.current) save(tier, next, session.current, done).catch(console.error);
  };

  const duel = state && duelOf(state);
  const pick = (side: Side) => {
    if (!duel || picked) return;
    const next = choose(state, duel[side]);
    const after = duelOf(next);
    const done = after === null;
    store(next, done);
    setStaying(after);
    setPicked(side);
    pending.current = setTimeout(() => show(done ? settle(next) : next), PICK_MS);
  };

  const undo = () => {
    if (!state || picked || state.past.length === 0) return;
    const next = undoChoice(state);
    store(next, false);
    show(next);
  };

  // ← / → choose, Space plays or pauses, Ctrl/Cmd+Z takes the last choice back. The game's keys are off meanwhile.
  const onKey = useRef((_: KeyboardEvent) => {});
  onKey.current = (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (!e.repeat) undo();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      if (!e.repeat) pick(e.key === "ArrowLeft" ? "left" : "right");
    } else if (e.key === " " && !(e.target instanceof Element && e.target.closest("button"))) {
      e.preventDefault();
      if (!e.repeat) (active === "left" ? left : right).current?.toggle();
    }
  };
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKey.current(e);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  const { done, total } = state ? progress(state) : { done: 0, total: 1 };
  const nameOf = (id: string) => byId.get(id)?.song.title ?? known.current.get(id)?.snapshot.song ?? "";
  const card = (side: Side, id: string) => (
    <DuelCard
      side={side}
      theme={byId.get(id)}
      snapshot={known.current.get(id)?.snapshot}
      active={active === side}
      picked={picked}
      leaves={picked !== null && staying?.[side] !== id}
      clipLen={clipLen}
      startMode={startMode}
      volume={volume}
      controls={side === "left" ? left : right}
      onListen={() => {
        dialog.current?.focus();
        setActive(side);
      }}
      onChoose={(byPointer) => {
        // The button just clicked must not take the next Space (play/pause).
        if (byPointer) dialog.current?.focus();
        pick(side);
      }}
    />
  );

  return (
    <dialog
      ref={dialog}
      className={styles.view}
      aria-labelledby="duel-title"
      data-duel=""
      tabIndex={-1}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={() => {
        if (!dialog.current?.open) onClose();
      }}
    >
      <header className={styles.header}>
        <h2 id="duel-title" className={styles.title}>
          Duel{" "}
          <span className={styles.tier} style={{ "--c": `var(--tier-${tier.color})` } as CSSProperties}>
            {tier.label}
          </span>
        </h2>
        <div className={styles.tools}>
          <button
            type="button"
            className={styles.tool}
            aria-label="Annuler le dernier choix"
            aria-keyshortcuts="Control+Z"
            disabled={!state || state.past.length === 0}
            onClick={undo}
          >
            Annuler
          </button>
          <button type="button" className={styles.tool} aria-label="Retour à la partie" onClick={onClose}>
            Retour
          </button>
        </div>
      </header>
      <div
        className={styles.progress}
        role="progressbar"
        aria-label="Avancement"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        aria-valuetext={state ? `${state.sorted.length} sur ${state.ids.length}` : undefined}
      >
        <span style={{ transform: `scaleX(${done / total})` }} />
      </div>
      {duel && (
        <div className={styles.pair}>
          {card("left", duel.left)}
          {card("right", duel.right)}
          <p className={styles.srOnly} aria-live="polite">
            {nameOf(duel.left)} ou {nameOf(duel.right)}
          </p>
        </div>
      )}
      {state && !duel && (
        <div className={styles.end}>
          <Board
            tiers={[tier]}
            placements={state.ids.flatMap((id) => {
              const p = known.current.get(id);
              return p ? [{ ...p, tier: tier.id }] : [];
            })}
            byId={byId}
          />
          <button type="button" className={styles.tool} onClick={() => show(startDuel(orderOf(state)))}>
            Recommencer
          </button>
        </div>
      )}
    </dialog>
  );
}
