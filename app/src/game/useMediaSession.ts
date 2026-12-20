import { useEffect, useLayoutEffect, useRef } from "react";
import type { Theme } from "../catalog/types";
import type { Range } from "../player/clip";
import { useUi } from "../state/ui";
import type { usePlayer } from "./usePlayer";

/** Same step as the double tap on the screen. */
export const SEEK_S = 5;
/** The system runs its own clock between two updates: it is corrected beyond this gap (loop, seek, buffering). */
const DRIFT_S = 1;

type Player = Pick<
  ReturnType<typeof usePlayer>,
  "time" | "range" | "setPlaying" | "seekBy" | "seekFrac" | "position"
>;

const session = (): MediaSession | undefined =>
  typeof navigator === "undefined" ? undefined : navigator.mediaSession;

/** Browsers refuse the actions they do not know (TypeError): the others still work. */
function setHandler(action: MediaSessionAction, handler: MediaSessionActionHandler | null): void {
  try {
    session()?.setActionHandler(action, handler);
  } catch {
    // Unsupported action.
  }
}

/** What the card shows, nothing more (no artist: DESIGN.md), with the local thumbnail only. */
export function metadataOf(theme: Theme, base = location.href): MediaMetadataInit {
  const thumb = new URL(theme.thumb, base);
  const local = thumb.protocol === "data:" || thumb.origin === new URL(base).origin;
  return {
    title: theme.song.title,
    artist: theme.anime.titleFr ?? theme.anime.title,
    artwork: local ? [{ src: thumb.href, sizes: "200x200" }] : [],
  };
}

/** Position inside the window of the current version, like the seek bar; null when there is no window yet. */
export function positionIn(t: number, [a, b]: Range): { duration: number; position: number } | null {
  const duration = b - a;
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(t)) return null;
  return { duration, position: Math.min(duration, Math.max(0, t - a)) };
}

function setPosition(state: MediaPositionState | null): void {
  try {
    if (state) session()?.setPositionState?.(state);
    else session()?.setPositionState?.();
  } catch {
    // Refused by the browser: no position shown.
  }
}

/**
 * Skipping is off like for the → key (single replay, tier edit mode, drag, notes), and behind a modal dialog or the search.
 * Read when the key is pressed: a headset does not wait for a render.
 */
function canSkipNow(): boolean {
  const { replay, review, editingTiers, drag, ratingOpen } = useUi.getState();
  return (
    (!replay || review !== null) &&
    !editingTiers &&
    !drag &&
    !ratingOpen &&
    !document.querySelector("dialog[open], search")
  );
}

/**
 * Media keys, headset buttons and lock screen (Media Session API) for the opening on screen, never the next one.
 * Everything is withdrawn when the card goes (page left, nothing more to rank). The YouTube fallback plays in an
 * iframe that has its own session: the browser may show that one instead.
 */
export function useMediaSession(theme: Theme, player: Player, onSkip: (() => void) | null): void {
  const playing = useUi((s) => s.playing);
  const failed = useUi((s) => s.videoError);
  const skippable = useUi((s) => (!s.replay || s.review !== null) && !s.editingTiers && !s.ratingOpen);
  const canSkip = onSkip !== null;
  const latest = useRef({ player, onSkip });
  useLayoutEffect(() => {
    latest.current = { player, onSkip };
  });

  useEffect(() => {
    const s = session();
    if (s && typeof MediaMetadata === "function") s.metadata = new MediaMetadata(metadataOf(theme));
  }, [theme]);

  useEffect(() => {
    const s = session();
    if (s) s.playbackState = failed ? "none" : playing ? "playing" : "paused";
  }, [playing, failed]);

  // Nothing to play or seek once every source has failed; skipping still works.
  useEffect(() => {
    if (failed) return;
    const handlers: Array<[MediaSessionAction, MediaSessionActionHandler]> = [
      ["play", () => latest.current.player.setPlaying(true)],
      ["pause", () => latest.current.player.setPlaying(false)],
      ["seekbackward", () => latest.current.player.seekBy(-SEEK_S)],
      ["seekforward", () => latest.current.player.seekBy(SEEK_S)],
      [
        "seekto",
        ({ seekTime }) => {
          const { range, seekFrac } = latest.current.player;
          const length = range[1] - range[0];
          if (seekTime !== undefined && length > 0) seekFrac(seekTime / length);
        },
      ],
    ];
    for (const [action, handler] of handlers) setHandler(action, handler);
    return () => {
      for (const [action] of handlers) setHandler(action, null);
    };
  }, [failed]);

  useEffect(() => {
    if (!skippable || !canSkip) return;
    setHandler("nexttrack", () => {
      if (canSkipNow()) latest.current.onSkip?.();
    });
    return () => setHandler("nexttrack", null);
  }, [skippable, canSkip]);

  const { time, position } = player;
  const [start, end] = player.range;
  const sent = useRef<{ key: string; position: number; at: number } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `time` says when to read the position again
  useEffect(() => {
    const state = failed ? null : positionIn(position(), [start, end]);
    if (!state) {
      if (sent.current) setPosition(null);
      sent.current = null;
      return;
    }
    const now = performance.now();
    const key = `${theme.id} ${start} ${end} ${playing}`;
    const last = sent.current;
    const expected = last ? last.position + (playing ? (now - last.at) / 1000 : 0) : 0;
    if (last?.key === key && Math.abs(expected - state.position) < DRIFT_S) return;
    setPosition(state);
    sent.current = { key, position: state.position, at: now };
  }, [theme.id, time, start, end, playing, failed, position]);

  useEffect(
    () => () => {
      const s = session();
      if (!s) return;
      s.metadata = null;
      s.playbackState = "none";
      setPosition(null);
      sent.current = null;
    },
    [],
  );
}
