import { useEffect } from "react";
import { getCatalog } from "../db/actions";
import { db } from "../db/db";
import { upcomingIds } from "../domain/queue";
import { clipRange, type Mode } from "../player/clip";
import { sourcesFor } from "./usePlayer";

/**
 * Warms the browser's media cache for an opening that may come next: a <video> made here, muted and never put in
 * the document (no next opening in the DOM), reads the file's head, its index (at the end of the webm) and the
 * part where playback will start. The player's own <video> then finds most of it in the cache.
 */
export function preloadVideo(url: string, startFor: (duration: number) => number): () => void {
  const v = document.createElement("video");
  v.muted = true;
  v.preload = "auto";
  const onMeta = () => {
    const at = Number.isFinite(v.duration) ? startFor(v.duration) : 0;
    if (at > 0) v.currentTime = at;
  };
  v.addEventListener("loadedmetadata", onMeta, { once: true });
  v.src = url;
  return () => {
    v.removeEventListener("loadedmetadata", onMeta);
    v.removeAttribute("src");
    v.load();
  };
}

/** Wait before preloading, so the opening on screen gets the bandwidth first. */
const PRELOAD_AFTER_MS = 1500;
/** Keep the preloaded data around a little after the next opening came, while the player reads it. */
const KEEP_MS = 8000;

async function upcomingFor(themeId: string): Promise<string[]> {
  const [queue, placements, skipped] = await Promise.all([
    db.meta.get("queue"),
    db.placements.toArray(),
    db.skipped.toArray(),
  ]);
  const state = queue?.value;
  // Only the queue's current opening has a next one (a replayed opening goes back to it).
  if (!state || state.current !== themeId) return [];
  const placedIds = new Set(placements.map((p) => p.themeId));
  return upcomingIds({
    themes: getCatalog().themes,
    placedIds,
    skipped,
    rankedCount: placements.length,
    state,
  });
}

/** Preloads what ranking or skipping the opening on screen would bring next. */
export function usePreloadNext(themeId: string, startMode: Mode, clipLen: number): void {
  useEffect(() => {
    let alive = true;
    const disposers: Array<() => void> = [];
    const timer = setTimeout(() => {
      upcomingFor(themeId)
        .then((ids) => {
          if (!alive) return;
          const { byId } = getCatalog();
          for (const id of ids) {
            const theme = byId.get(id);
            const url = theme && sourcesFor(theme)[0];
            if (!theme || !url || url.startsWith("youtube:")) continue;
            disposers.push(
              preloadVideo(url, (d) => clipRange(startMode, theme.highlight.start, clipLen, d)[0]),
            );
          }
        })
        .catch(() => {});
    }, PRELOAD_AFTER_MS);
    return () => {
      alive = false;
      clearTimeout(timer);
      if (disposers.length === 0) return;
      setTimeout(() => {
        for (const dispose of disposers) dispose();
      }, KEEP_MS);
    };
  }, [themeId, startMode, clipLen]);
}
