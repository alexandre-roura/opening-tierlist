import {
  type Announcements,
  type CollisionDetection,
  DndContext,
  type DragEndEvent,
  type DraggableNode,
  type DragMoveEvent,
  DragOverlay,
  type DragStartEvent,
  getClientRect,
  KeyboardSensor,
  type KeyboardSensorOptions,
  type MeasuringConfiguration,
  MouseSensor,
  type MouseSensorOptions,
  type ScreenReaderInstructions,
  TouchSensor,
  type TouchSensorOptions,
  useDraggable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { getEventCoordinates } from "@dnd-kit/utilities";
import type {
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  ReactNode,
  TouchEvent as ReactTouchEvent,
  Ref,
} from "react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Board } from "../board/Board";
import type { Theme } from "../catalog/types";
import type { Placement } from "../db/db";
import { useFlags } from "../db/hooks";
import { insertionIndex, type Point, tilePx } from "../domain/insertion";
import type { Tier, TierDef } from "../domain/tiers";
import type { Mode } from "../player/clip";
import type { Sound } from "../player/sound";
import { type DragInfo, useUi } from "../state/ui";
import { menuPoint } from "../ui/inScreen";
import { reducedMotion } from "../ui/media";
import { ease } from "../ui/motion";
import { moveReplayed, moveTile, rankCurrent } from "./commands";
import styles from "./DndBoard.module.css";
import { captureFrame, DragGhost, GHOST_MAX_W } from "./DragGhost";
import { PlayerCard, type PlayerControls, type ReplayInfo } from "./PlayerCard";
import { TileMenuHost } from "./TileMenu";
import { useFloating } from "./useFloating";

export const CARD_ID = "current";
export const DROP_MS = 200;
/** After the command, the landing ghost waits for the tile to be in `placements`, at most this long. */
export const SETTLE_MS = 600;
/** A tile, or the card, held under the finger and let go within this distance (px): not a drag, its menu. */
export const HOLD_PX = 10;
const SCROLL_EDGE = 60;
const SCROLL_STEP = 12;

// --- Sensors: the seek bar (and anything marked data-no-drag) never starts a drag ---------------------------

const NO_DRAG = "[role=slider], [data-no-drag]";
// While a drop is still settling (ghost gliding, command in flight) `drag` stays set: no new drag starts.
// Nothing is dragged while the tiers are being edited.
const busy = () => useUi.getState().drag !== null || useUi.getState().editingTiers;
const blocked = (target: EventTarget | null) =>
  busy() || (target instanceof Element && target.closest(NO_DRAG) !== null);

export class GuardedMouseSensor extends MouseSensor {
  static activators = [
    {
      eventName: "onMouseDown" as const,
      handler: (event: ReactMouseEvent, options: MouseSensorOptions) =>
        !blocked(event.target) && (MouseSensor.activators[0]?.handler(event, options) ?? false),
    },
  ];
}

export class GuardedTouchSensor extends TouchSensor {
  static activators = [
    {
      eventName: "onTouchStart" as const,
      handler: (event: ReactTouchEvent, options: TouchSensorOptions) =>
        !blocked(event.target) && (TouchSensor.activators[0]?.handler(event, options) ?? false),
    },
  ];
}

export class GuardedKeyboardSensor extends KeyboardSensor {
  static activators = [
    {
      eventName: "onKeyDown" as const,
      handler: (
        event: ReactKeyboardEvent,
        options: KeyboardSensorOptions,
        context: { active: DraggableNode },
        // Enter or Space on a button inside the card presses it, it does not lift the card.
      ) =>
        !busy() &&
        event.target === event.currentTarget &&
        (KeyboardSensor.activators[0]?.handler(event, options, context) ?? false),
    },
  ];
}

// --- Helpers ------------------------------------------------------------------------------------------------

type Ghost = {
  kind: DragInfo["kind"];
  frame: HTMLCanvasElement | null;
  thumb?: string;
  /** Large size (card frame); tiles are always tile-sized. */
  width: number;
  height: number;
  /** Pointer position inside the overlay wrapper (which has the dragged element's size). */
  anchor: Point;
};

type Landing = { ghost: Ghost; from: DOMRect; to: DOMRect; tilt: number };

// The ghost shrinks around its centre: measure the overlay as a point at that centre, so the collision rect
// (used for keyboard drags, which have no pointer) follows what the user sees.
/**
 * Rect of a dragged tile at the start of its drag. The tile is then hidden (display: none) and moved to the end
 * of its row; dnd-kit re-measures the active node on every DOM change, which would put the ghost at the top-left
 * corner of the screen. A hidden draggable keeps its starting rect instead.
 */
const hiddenStart = new WeakMap<Element, ReturnType<typeof getClientRect>>();

const measuring: MeasuringConfiguration = {
  draggable: {
    measure: (el) => {
      if (el instanceof HTMLElement && el.hidden) return hiddenStart.get(el) ?? getClientRect(el);
      const r = getClientRect(el);
      hiddenStart.set(el, r);
      return r;
    },
  },
  dragOverlay: {
    measure: (el) => {
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      return { left: x, right: x, top: y, bottom: y, width: 0, height: 0 };
    },
  },
};

const instructions: ScreenReaderInstructions = {
  draggable:
    "Pour saisir, appuyez sur Entrée. Déplacez avec les flèches, puis Entrée pour déposer, Échap pour annuler. " +
    "Sur une case, R pour réécouter, Maj+F10 pour son menu.",
};

// --- The card, as a draggable -------------------------------------------------------------------------------

function DraggableCard({
  theme,
  floating,
  replaying,
  disabled,
  onMenu,
  children,
}: {
  theme: Theme;
  floating: boolean;
  replaying: boolean;
  /** Edit mode: not draggable (aria-disabled, which also drops the grab cursor). */
  disabled: boolean;
  /** Right click, or Shift+F10. */
  onMenu?: (themeId: string, x: number, y: number, card: true) => void;
  children: ReactNode;
}) {
  const lifted = useUi((s) => s.drag?.kind === "current");
  const { attributes, listeners, setNodeRef } = useDraggable({
    id: CARD_ID,
    disabled,
    data: { kind: "current" },
    attributes: { role: "group", roleDescription: "carte déplaçable" },
  });
  return (
    // biome-ignore lint/a11y/useSemanticElements: a dnd-kit draggable wrapper, not a form fieldset
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      role="group"
      aria-label={`${replaying ? "Réécoute" : "Opening en cours"} : ${theme.song.title}`}
      className={floating ? styles.floating : undefined}
      data-floating-card={floating || undefined}
      style={{ opacity: lifted ? 0.35 : undefined }}
      aria-keyshortcuts={onMenu ? "Shift+F10" : undefined}
      onContextMenu={(e) => {
        // The notes, the playlists and the reports, opened from the card, are not the card: nor what they portal.
        const on = e.target as Element;
        if (!onMenu || !e.currentTarget.contains(on) || on.closest("dialog, [role=dialog], [role=menu]"))
          return;
        e.preventDefault();
        const { x, y } = menuPoint(e);
        onMenu(theme.id, x, y, true);
      }}
    >
      {children}
    </div>
  );
}

// --- DndBoard -----------------------------------------------------------------------------------------------

type Props = {
  /** Board rows, sorted by `order`. */
  tiers: readonly TierDef[];
  current: Theme | null;
  placements: Placement[];
  byId: Map<string, Theme>;
  onSkip: () => void;
  /** Shown in the card's place when there is no current opening. */
  empty?: ReactNode;
  /** Rendered between the card and the board (the section title). */
  heading?: ReactNode;
  controls?: Ref<PlayerControls>;
  /** Passed on to the card. */
  clipLen?: number;
  startMode?: Mode;
  sound?: Sound;
  /** Edit mode (useUi.editingTiers): each tier cell's editor. */
  tierEditor?: (tier: TierDef, index: number) => ReactNode;
  /** A ranked opening replayed in the card instead of `current`; dropping the card moves it. */
  replay?: { theme: Theme; info: ReplayInfo } | null;
  /** A tile click (not a drag): replay that opening. */
  onReplay?: (themeId: string) => void;
  /** « Retour à la partie ». */
  onBack?: () => void;
  /** The tier the notes of the opening on screen point to: its letter is marked. */
  suggestedId?: Tier | null;
  /** The suggested letter pulses once (the note is revealed); `n` restarts it. Never ranks. */
  pulse?: { tier: Tier; n: number } | null;
};

/** The player card and the board in one DndContext: drag the card (or a tile) onto a row to rank (or move) it. */
export function DndBoard({
  tiers,
  current,
  placements,
  byId,
  onSkip,
  empty,
  heading,
  controls,
  clipLen,
  startMode,
  sound,
  tierEditor,
  replay = null,
  onReplay,
  onBack,
  suggestedId = null,
  pulse = null,
}: Props) {
  const drag = useUi((s) => s.drag);
  const editing = useUi((s) => s.editingTiers);
  const freshId = useUi((s) => s.freshId);
  const setDrag = useUi((s) => s.setDrag);
  const flagged = useFlags();

  const [ghost, setGhost] = useState<Ghost | null>(null);
  const [landing, setLanding] = useState<Landing | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  // The theme in the card: the replayed one, else the opening being played.
  const shown = replay?.theme ?? current;
  const floating = useFloating(cardRef, drag !== null, shown !== null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const tilt = useRef(0);
  const point = useRef<Point | null>(null);
  const fromPointer = useRef(false);
  const tile = useRef(82.5);
  const raf = useRef(0);
  const placementsRef = useRef(placements);
  const tiersRef = useRef(tiers);
  useLayoutEffect(() => {
    placementsRef.current = placements;
    tiersRef.current = tiers;
  });
  // A committed drop waiting for its tile to show up in `placements` before the ghost and hole go away.
  const settle = useRef<{ themeId: string; tier: Tier; index: number; done: () => void } | null>(null);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const later = useCallback((fn: () => void, ms: number) => {
    const t = setTimeout(() => {
      timers.current.delete(t);
      fn();
    }, ms);
    timers.current.add(t);
  }, []);
  useLayoutEffect(() => {
    const s = settle.current;
    if (!s) return;
    const ids = placements.filter((p) => p.tier === s.tier).map((p) => p.themeId);
    if (ids.indexOf(s.themeId) === s.index) s.done();
  }, [placements]);

  const sensors = useSensors(
    useSensor(GuardedMouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(GuardedTouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(GuardedKeyboardSensor),
  );

  // Rows are hit-tested live against the pointer (rows grow when the hole wraps, the page auto-scrolls).
  // Keyboard drags have no pointer: the ghost's centre stands in for it.
  const collision: CollisionDetection = useCallback(
    ({ droppableContainers, pointerCoordinates, collisionRect }) => {
      fromPointer.current = pointerCoordinates != null;
      const p = pointerCoordinates ?? {
        x: collisionRect.left + collisionRect.width / 2,
        y: collisionRect.top + collisionRect.height / 2,
      };
      point.current = p;
      for (const c of droppableContainers) {
        const r = c.node.current?.getBoundingClientRect();
        if (r && p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom) {
          return [{ id: c.id, data: { droppableContainer: c, value: 0 } }];
        }
      }
      return [];
    },
    [],
  );

  const stopScroll = useCallback(() => {
    cancelAnimationFrame(raf.current);
    raf.current = 0;
  }, []);

  const startScroll = useCallback(() => {
    const step = () => {
      const p = point.current;
      if (p && fromPointer.current) {
        if (p.y < SCROLL_EDGE) window.scrollBy(0, -SCROLL_STEP);
        else if (p.y > window.innerHeight - SCROLL_EDGE) window.scrollBy(0, SCROLL_STEP);
      }
      raf.current = requestAnimationFrame(step);
    };
    stopScroll();
    raf.current = requestAnimationFrame(step);
  }, [stopScroll]);

  const endDrag = useCallback(() => {
    stopScroll();
    delete document.body.dataset.dragging;
    setGhost(null);
  }, [stopScroll]);

  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const t of pending) clearTimeout(t);
      pending.clear();
      settle.current = null;
      endDrag();
      useUi.getState().setDrag(null);
    };
  }, [endDrag]);

  const onDragStart = ({ active, activatorEvent }: DragStartEvent) => {
    const kind: DragInfo["kind"] = active.id === CARD_ID ? "current" : "tile";
    const themeId = kind === "current" ? (shown?.id ?? "") : String(active.id);
    // dnd-kit has not measured the active node yet at this point: measure the same box ourselves.
    // The card is measured on the draggable itself, which is the fixed frame when floating.
    const node =
      kind === "current"
        ? cardRef.current?.firstElementChild
        : boardRef.current?.querySelector(`[data-theme-id="${CSS.escape(themeId)}"]`);
    const rect = node?.getBoundingClientRect() ?? new DOMRect();
    const at = getEventCoordinates(activatorEvent);
    const anchor = at
      ? { x: at.x - rect.left, y: at.y - rect.top }
      : { x: rect.width / 2, y: rect.height / 2 };
    tile.current = tilePx();
    point.current = at;
    fromPointer.current = at != null;

    if (kind === "current") {
      const video = cardRef.current?.querySelector("video") ?? null;
      const vw = video?.getBoundingClientRect().width || GHOST_MAX_W;
      const width = Math.min(vw, GHOST_MAX_W);
      const height = (width * 9) / 16;
      // Nothing to capture yet, or a YouTube clip: the cover.
      const ready = video !== null && !video.hidden && video.readyState >= 2 && video.videoWidth > 0;
      const thumb = ready ? undefined : shown?.thumb;
      setGhost({ kind, frame: captureFrame(video, width, height), thumb, width, height, anchor });
    } else {
      const thumb = (active.data.current as { thumb?: string } | undefined)?.thumb;
      setGhost({ kind, frame: null, thumb, width: tile.current, height: tile.current, anchor });
    }
    setLanding(null);
    const replayed = kind === "current" && replay !== null;
    setDrag({ kind, themeId, overTier: null, index: null, ...(replayed && { replayed }) });
    document.body.dataset.dragging = "";
    startScroll();
  };

  const track = ({ over }: DragMoveEvent) => {
    const d = useUi.getState().drag;
    if (!d) return;
    const overId = over?.id;
    const tier = tiersRef.current.some((t) => t.id === overId) ? String(overId) : null;
    let index: number | null = null;
    const zone = tier && boardRef.current?.querySelector(`[data-tier="${tier}"] [data-tiles]`);
    if (tier && zone && point.current) {
      const count = placementsRef.current.filter((p) => p.tier === tier && p.themeId !== d.themeId).length;
      index = insertionIndex(point.current, zone.getBoundingClientRect(), tile.current, count);
    }
    if (tier !== d.overTier || index !== d.index) setDrag({ ...d, overTier: tier, index });
  };

  const onDragEnd = ({ activatorEvent, delta }: DragEndEvent) => {
    const d = useUi.getState().drag;
    if (d && activatorEvent.type === "touchstart" && Math.hypot(delta.x, delta.y) < HOLD_PX) {
      const at = getEventCoordinates(activatorEvent);
      endDrag();
      setDrag(null);
      if (at) useUi.setState({ tileMenu: { themeId: d.themeId, ...at, card: d.kind === "current" } });
      return;
    }
    const holeRect = boardRef.current?.querySelector("[data-hole]")?.getBoundingClientRect();
    const ghostRect = ghostRef.current?.getBoundingClientRect();
    const g = ghost;
    endDrag();
    if (!d || d.overTier == null || d.index == null) {
      setDrag(null);
      return;
    }
    const { overTier: tier, index } = d;
    let commit: (() => Promise<boolean>) | null;
    // The card during a replay moves the replayed tile (if that replay is still on), like a tile drag.
    const replayed = d.kind === "current" && useUi.getState().replay?.themeId === d.themeId;
    if (d.kind === "current" && !replayed) {
      // the theme captured at drag start: if the queue moved on meanwhile, nothing is ranked
      commit = () => rankCurrent(tier, index, d.themeId);
    } else {
      const same = placementsRef.current.filter((p) => p.tier === tier && p.themeId !== d.themeId);
      const was = placementsRef.current.find((p) => p.themeId === d.themeId);
      const unchanged = was?.tier === tier && same.filter((p) => p.order < was.order).length === index;
      // Dropped back on its place, the card still confirms an opening marked « à revoir » (moveReplayed decides).
      if (replayed) commit = () => moveReplayed(tier, index, d.themeId);
      else commit = unchanged ? null : () => moveTile(d.themeId, tier, index);
    }
    let cleared = false;
    const finish = () => {
      if (cleared) return;
      cleared = true;
      settle.current = null;
      setLanding(null);
      if (useUi.getState().drag === d) setDrag(null);
    };
    const run = () => {
      if (!commit) return finish();
      commit()
        .then((applied) => {
          if (!applied) return finish();
          settle.current = { themeId: d.themeId, tier, index, done: finish };
          const ids = placementsRef.current.filter((p) => p.tier === tier).map((p) => p.themeId);
          if (ids.indexOf(d.themeId) === index) return finish();
          later(finish, SETTLE_MS);
        })
        .catch((e: unknown) => {
          console.error(e);
          finish();
        });
    };
    if (g && holeRect && ghostRect && !reducedMotion()) {
      setLanding({ ghost: g, from: ghostRect, to: holeRect, tilt: tilt.current });
      // Not cancelled on unmount: a drop the user made still lands.
      setTimeout(run, DROP_MS);
    } else {
      run();
    }
  };

  const onDragCancel = () => {
    endDrag();
    setDrag(null);
  };

  // A tier-letter click ranks the opening on screen (moves it when replayed), never one that replaced it, and
  // waits for a drop to settle.
  // Stable callbacks (read through a ref): the memoised rows and tiles do not re-render on every drag move.
  const onScreen = useRef({ shown, replay, onReplay });
  useLayoutEffect(() => {
    onScreen.current = { shown, replay, onReplay };
  });
  const rankOnScreen = useCallback((tier: Tier) => {
    const on = onScreen.current;
    if (!on.shown || busy()) return;
    const id = on.shown.id;
    const run = on.replay ? moveReplayed(tier, undefined, id) : rankCurrent(tier, undefined, id);
    run.catch(console.error);
  }, []);

  // A click that ends a drag (or lands while a drop settles) is not a replay request.
  const replayTile = useCallback((themeId: string) => {
    if (busy()) return;
    onScreen.current.onReplay?.(themeId);
  }, []);

  const openMenu = useCallback((themeId: string, x: number, y: number, card = false) => {
    if (!busy()) useUi.setState({ tileMenu: { themeId, x, y, card } });
  }, []);

  /** The file on screen, for a report. */
  const source = () => (controls && "current" in controls ? controls.current?.source() : undefined);

  const name = (id: string | number) =>
    id === CARD_ID ? (shown?.song.title ?? "") : (byId.get(String(id))?.song.title ?? String(id));
  const label = (id: string | number) => tiers.find((t) => t.id === id)?.label ?? String(id);
  const announcements: Announcements = {
    onDragStart: ({ active }) => `« ${name(active.id)} » saisi.`,
    onDragOver: ({ over }) => (over ? `Au-dessus du tier ${label(over.id)}.` : "Hors du tableau."),
    onDragEnd: ({ active, over }) =>
      over ? `« ${name(active.id)} » déposé en ${label(over.id)}.` : `« ${name(active.id)} » reposé.`,
    onDragCancel: ({ active }) => `Glisser de « ${name(active.id)} » annulé.`,
  };

  const small = ghost?.kind === "tile" || drag?.overTier != null;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      measuring={measuring}
      autoScroll={false}
      accessibility={{ announcements, screenReaderInstructions: instructions }}
      onDragStart={onDragStart}
      onDragMove={track}
      onDragOver={track}
      onDragEnd={onDragEnd}
      onDragCancel={onDragCancel}
    >
      <div ref={cardRef} className={styles.slot}>
        {shown ? (
          <DraggableCard
            theme={shown}
            floating={floating}
            replaying={replay !== null}
            disabled={editing}
            onMenu={editing ? undefined : openMenu}
          >
            <PlayerCard
              theme={shown}
              onSkip={onSkip}
              floating={floating}
              controls={controls}
              clipLen={clipLen}
              startMode={startMode}
              sound={sound}
              replay={replay?.info ?? null}
              onBack={onBack}
              tiers={tiers}
              onRank={rankOnScreen}
            />
          </DraggableCard>
        ) : (
          empty
        )}
      </div>
      {heading}
      <div ref={boardRef}>
        <Board
          dnd={!editing}
          tiers={tiers}
          placements={placements}
          byId={byId}
          onLabel={shown && !editing ? rankOnScreen : undefined}
          labelVerb={replay ? "Déplacer" : "Classer"}
          editor={editing ? tierEditor : undefined}
          hole={
            drag?.overTier != null && drag.index != null ? { tier: drag.overTier, index: drag.index } : null
          }
          // A dragged tile leaves its place, and so does a replayed one dragged by the card.
          hiddenId={drag && (drag.kind === "tile" || drag.replayed) ? drag.themeId : null}
          freshId={freshId}
          onReplay={editing || !onReplay ? undefined : replayTile}
          onMenu={editing ? undefined : openMenu}
          replayId={replay?.theme.id ?? null}
          flagged={flagged}
          suggestedId={editing ? null : suggestedId}
          pulse={editing ? null : pulse}
        />
      </div>
      {!editing && (
        <TileMenuHost
          tiers={tiers}
          placements={placements}
          byId={byId}
          onReplay={onReplay}
          shownId={shown?.id ?? null}
          replayId={replay?.theme.id ?? null}
          onRank={rankOnScreen}
          source={source}
        />
      )}
      {createPortal(
        <DragOverlay dropAnimation={null} style={{ pointerEvents: "none" }}>
          {ghost && (
            <DragGhost
              ref={ghostRef}
              frame={ghost.frame}
              thumb={ghost.thumb}
              width={small ? tile.current : ghost.width}
              height={small ? tile.current : ghost.height}
              small={small}
              tilt={tilt}
              style={{ left: ghost.anchor.x, top: ghost.anchor.y, translate: "-50% -50%" }}
            />
          )}
        </DragOverlay>,
        document.body,
      )}
      {landing && createPortal(<LandingGhost landing={landing} />, document.body)}
    </DndContext>
  );
}

/** After the drop, the ghost glides into the hole (0.2s) before the tile appears. */
function LandingGhost({ landing }: { landing: Landing }) {
  const ref = useRef<HTMLDivElement>(null);
  const { from, to, ghost, tilt } = landing;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof el.animate !== "function") return;
    el.animate(
      [
        {
          left: `${from.left}px`,
          top: `${from.top}px`,
          width: `${from.width}px`,
          height: `${from.height}px`,
        },
        { left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px` },
      ],
      { duration: DROP_MS, easing: ease(), fill: "forwards" },
    );
    // It straightens up as it lands.
    el.querySelector("[data-body]")?.animate([{ rotate: `${tilt}deg` }, { rotate: "0deg" }], {
      duration: DROP_MS,
      easing: ease(),
    });
  }, [from, to, tilt]);
  return (
    <DragGhost
      ref={ref}
      frame={ghost.frame}
      thumb={ghost.thumb}
      width={from.width}
      height={from.height}
      small
      style={{
        position: "fixed",
        left: from.left,
        top: from.top,
        zIndex: 1000,
        transition: "none",
        animation: "none",
      }}
    />
  );
}
