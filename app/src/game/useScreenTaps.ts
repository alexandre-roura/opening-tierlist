import { type PointerEvent as ReactPointerEvent, useCallback, useEffect, useRef, useState } from "react";

/** Délai sans geste avant que les contrôles s'effacent (pendant la lecture seulement). */
export const IDLE_MS = 2500;
/** Fenêtre d'un double toucher sur un côté ; au-delà, le toucher est simple. */
export const TAP_WINDOW_MS = 300;
/** Durée de l'indication « −5 s » ; un toucher du même côté pendant ce temps recule ou avance encore. */
export const SEEK_SHOW_MS = 700;
/** Saut d'un double toucher sur un côté, en secondes. */
export const SEEK_STEP = 5;
/** Après le toucher qui fait apparaître les contrôles, ils ne réagissent pas encore (pas de classement par accident). */
export const WAKE_GUARD_MS = 400;
/** Un toucher plus long (appui long : glisser la carte) ou qui bouge (défilement) n'est pas un toucher. */
const TAP_MAX_MS = 250;
const TAP_SLOP_PX = 10;

export type Zone = "left" | "center" | "right";
export type Side = Exclude<Zone, "center">;

/** Tiers gauche, centre, tiers droit de l'écran. */
export function zoneOf(x: number, width: number): Zone {
  if (width <= 0) return "center";
  const f = x / width;
  return f < 1 / 3 ? "left" : f > 2 / 3 ? "right" : "center";
}

/** Indication d'un saut en cours : le côté et le total cumulé (en secondes). */
export type SeekHint = { side: Side; total: number; key: number };

type Options = {
  playing: boolean;
  toggle: () => void;
  seekBy: (seconds: number) => void;
};

/**
 * Gestes au doigt sur l'écran du lecteur, comme sur YouTube : un toucher fait apparaître les contrôles (ou les
 * cache), un toucher au centre quand ils sont là met en pause ou relance, un double toucher sur un côté recule ou
 * avance de 5 s (chaque toucher de plus en rajoute 5). La souris garde le clic et le double-clic.
 */
export function useScreenTaps({ playing, toggle, seekBy }: Options) {
  const [shown, setShown] = useState(false);
  const [touched, setTouched] = useState(false);
  const [waking, setWaking] = useState(false);
  const [stamp, setStamp] = useState(0);
  const [seek, setSeek] = useState<SeekHint | null>(null);

  /** Affiche les contrôles (`finger` : au doigt) et relance le délai avant qu'ils s'effacent. */
  const show = useCallback((finger = false) => {
    setShown(true);
    setTouched(finger);
    setStamp((s) => s + 1);
  }, []);
  const hide = useCallback(() => setShown(false), []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: stamp restarts the delay
  useEffect(() => {
    if (!shown || !playing) return;
    const t = setTimeout(() => setShown(false), IDLE_MS);
    return () => clearTimeout(t);
  }, [shown, playing, stamp]);

  useEffect(() => {
    if (!waking) return;
    const t = setTimeout(() => setWaking(false), WAKE_GUARD_MS);
    return () => clearTimeout(t);
  }, [waking]);

  useEffect(() => {
    if (!seek) return;
    const t = setTimeout(() => setSeek(null), SEEK_SHOW_MS);
    return () => clearTimeout(t);
  }, [seek]);

  const wake = useCallback(() => {
    show(true);
    setWaking(true);
  }, [show]);

  // Latest values for the timers and handlers.
  const live = useRef({ shown, toggle, seekBy, wake, show, hide });
  live.current = { shown, toggle, seekBy, wake, show, hide };

  const down = useRef<{ id: number; x: number; y: number; at: number } | null>(null);
  const pending = useRef<{ side: Side; at: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const lastSeek = useRef<{ side: Side; at: number; total: number; key: number } | null>(null);
  useEffect(() => () => clearTimeout(pending.current?.timer), []);

  const single = useCallback(() => {
    const l = live.current;
    if (l.shown) l.hide();
    else l.wake();
  }, []);

  const doSeek = useCallback((side: Side, now: number) => {
    const prev = lastSeek.current;
    const going = prev && prev.side === side && now - prev.at < SEEK_SHOW_MS;
    const next = {
      side,
      at: now,
      total: going ? prev.total + SEEK_STEP : SEEK_STEP,
      key: (prev?.key ?? 0) + 1,
    };
    lastSeek.current = next;
    live.current.seekBy(side === "left" ? -SEEK_STEP : SEEK_STEP);
    setSeek({ side, total: next.total, key: next.key });
  }, []);

  /** Le même saut au clavier (J et L), avec la même indication. */
  const jump = useCallback((side: Side) => doSeek(side, performance.now()), [doSeek]);

  /** Un toucher dans une zone, à l'instant `now` (ms). */
  const tap = useCallback(
    (zone: Zone, now: number) => {
      const p = pending.current;
      if (zone === "center") {
        if (p) clearTimeout(p.timer);
        pending.current = null;
        lastSeek.current = null;
        const l = live.current;
        if (l.shown) {
          l.toggle();
          l.show(true);
        } else l.wake();
        return;
      }
      const prev = lastSeek.current;
      if (prev && prev.side === zone && now - prev.at < SEEK_SHOW_MS) {
        doSeek(zone, now);
        return;
      }
      if (p && p.side === zone && now - p.at < TAP_WINDOW_MS) {
        clearTimeout(p.timer);
        pending.current = null;
        doSeek(zone, now);
        return;
      }
      if (p) clearTimeout(p.timer);
      lastSeek.current = null;
      pending.current = {
        side: zone,
        at: now,
        timer: setTimeout(() => {
          pending.current = null;
          single();
        }, TAP_WINDOW_MS),
      };
    },
    [doSeek, single],
  );

  const onPointerDown = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType !== "touch") return;
    const target = e.target as Element | null;
    if (target?.closest("[data-controls], button, input, a")) {
      // A control in use: the controls stay.
      if (live.current.shown) live.current.show(true);
      down.current = null;
      return;
    }
    down.current = { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp };
  }, []);

  const onPointerUp = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const d = down.current;
      down.current = null;
      if (e.pointerType !== "touch" || !d || d.id !== e.pointerId) return;
      if (e.timeStamp - d.at > TAP_MAX_MS) return;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > TAP_SLOP_PX) return;
      const rect = e.currentTarget.getBoundingClientRect();
      tap(zoneOf(e.clientX - rect.left, rect.width), performance.now());
    },
    [tap],
  );

  const onPointerCancel = useCallback(() => {
    down.current = null;
  }, []);

  return {
    /** Contrôles visibles. */
    shown,
    /** Contrôles appelés au doigt : le bouton du milieu les accompagne, là où toucher met en pause. */
    touched: shown && touched,
    /** Contrôles qui viennent d'apparaître : visibles mais pas encore actifs. */
    waking,
    seek,
    show,
    hide,
    tap,
    jump,
    handlers: { onPointerDown, onPointerUp, onPointerCancel },
  };
}
