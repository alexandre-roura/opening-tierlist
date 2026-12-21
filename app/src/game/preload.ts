import { type RefObject, useEffect } from "react";
import { getCatalog, queueThemes } from "../db/actions";
import { db } from "../db/db";
import { upcomingIds } from "../domain/queue";
import { clipRange, type Mode } from "../player/clip";
import { sourcesFor } from "./usePlayer";

/**
 * Warms the browser's media cache for an opening that may come next: a <video> made here, muted and never put in
 * the document (no next opening in the DOM), reads the file's head, its index (at the end of the webm) and the
 * part where playback will start, then stops there. Reading further ahead would take bandwidth from the opening on
 * screen, and make Chrome forget the key frame before the start: the player would download it again.
 * `urls`: the files to try in order, like the player does. Returns what drops it all.
 */
export function preloadVideo(urls: readonly string[], startFor: (duration: number) => number): () => void {
  const v = document.createElement("video");
  v.muted = true;
  v.preload = "auto";
  let attempt = 0;
  const release = () => {
    for (const [e, f] of events) v.removeEventListener(e, f);
    v.removeAttribute("src");
    v.load();
  };
  const onMeta = () => {
    const at = Number.isFinite(v.duration) ? startFor(v.duration) : 0;
    if (at > 0) v.currentTime = at;
  };
  const onSeeked = () => {
    v.preload = "metadata";
  };
  const onError = () => {
    attempt += 1;
    const next = urls[attempt];
    if (next) v.src = next;
    else release();
  };
  const events: Array<[string, () => void]> = [
    ["loadedmetadata", onMeta],
    ["seeked", onSeeked],
    ["error", onError],
  ];
  for (const [e, f] of events) v.addEventListener(e, f);
  v.src = urls[0] ?? "";
  return release;
}

/**
 * Never preloaded from there: past some 6 requests in a row, then 8 a minute (measured 2026-12-20), AnimeThemes
 * answers 503. An opening takes 3, so one fetched ahead would leave none for the one to play. The mirror has no limit.
 */
const ANIMETHEMES = "https://v.animethemes.moe/";

/** Wait before preloading, so the opening on screen gets the bandwidth first. */
const PRELOAD_AFTER_MS = 1500;
/** Then how often the opening on screen is checked, until it has HEADROOM_S seconds ahead. */
const CHECK_MS = 500;
const HEADROOM_S = 5;

/** Whether the opening on screen can share the bandwidth: enough buffered ahead, or no file loading at all. */
export function hasHeadroom(v: HTMLVideoElement | null): boolean {
  if (!v?.hasAttribute("src") || v.error) return true;
  // The browser stopped fetching by itself: it has what it wants.
  const idle = v.networkState === HTMLMediaElement.NETWORK_IDLE;
  if (idle && v.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) return true;
  const t = v.currentTime;
  for (let i = 0; i < v.buffered.length; i++) {
    const end = v.buffered.end(i);
    if (v.buffered.start(i) <= t && t <= end) return end - t >= HEADROOM_S || end >= v.duration - 0.5;
  }
  return false;
}

/** The browser's data saver (Chrome, Android). */
const savesData = () => (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;

async function upcomingFor(themeId: string): Promise<string[]> {
  const [queue, placements, skipped, themes] = await Promise.all([
    db.meta.get("queue"),
    db.placements.toArray(),
    db.skipped.toArray(),
    queueThemes(),
  ]);
  const state = queue?.value;
  // Only the queue's current opening has a next one (a replayed opening goes back to it).
  if (!state || state.current !== themeId) return [];
  const placedIds = new Set(placements.map((p) => p.themeId));
  return upcomingIds({
    themes,
    placedIds,
    skipped,
    rankedCount: placements.length,
    state,
  });
}

/**
 * Preloads what ranking or skipping the opening on screen (played by `video`) would bring next.
 * `enabled` is the one switch: nothing is fetched while it is false.
 */
export function usePreloadNext(
  video: RefObject<HTMLVideoElement | null>,
  themeId: string,
  startMode: Mode,
  clipLen: number,
  enabled: boolean,
): void {
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const disposers: Array<() => void> = [];
    const start = async () => {
      const ids = await upcomingFor(themeId);
      if (!alive) return;
      const { byId } = getCatalog();
      for (const id of ids) {
        const theme = byId.get(id);
        if (!theme) continue;
        const sources = sourcesFor(theme);
        const stop = sources.findIndex((s) => s.startsWith("youtube:") || s.startsWith(ANIMETHEMES));
        const files = stop === -1 ? sources : sources.slice(0, stop);
        if (files.length === 0) continue;
        disposers.push(
          preloadVideo(files, (d) => clipRange(startMode, theme.highlight.start, clipLen, d)[0]),
        );
      }
    };
    const check = () => {
      if (savesData()) return;
      if (hasHeadroom(video.current)) start().catch(() => {});
      else timer = setTimeout(check, CHECK_MS);
    };
    let timer = setTimeout(check, PRELOAD_AFTER_MS);
    return () => {
      alive = false;
      clearTimeout(timer);
      for (const dispose of disposers) dispose();
    };
  }, [video, themeId, startMode, clipLen, enabled]);
}
