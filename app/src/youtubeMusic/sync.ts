import type { Theme } from "../catalog/types";
import { db } from "../db/db";
import { byOrder } from "../domain/order";
import { type YouTubeClient, YouTubeError } from "./api";
import { type Op, planOps, type SlotPlan, targets, videoIndex, wanted } from "./plan";
import {
  getOptions,
  getPlaylists,
  getTracks,
  pushHistory,
  setPlaylist,
  setSynced,
  type Track,
  type Version,
  videoFor,
  videosOf,
} from "./store";

export type PlanResult = SlotPlan & { playlistId: string | null };

/** Clé stable d'une opération (cases de l'aperçu). */
export const opKey = (slot: string, op: Op) =>
  `${slot}:${op.kind}:${op.kind === "add" ? op.videoId : op.item.itemId}`;

/** Ce que la synchro ferait, playlist par playlist, sans rien écrire (lectures seulement). */
export async function buildPlan(yt: YouTubeClient, themes: readonly Theme[]): Promise<PlanResult[]> {
  const [placements, tiers, options, tracks, playlists] = await Promise.all([
    db.placements.toArray(),
    db.tiers.toArray(),
    getOptions(),
    getTracks(),
    getPlaylists(),
  ]);
  const byId = new Map(themes.map((t) => [t.id, t]));
  const index = videoIndex(themes, tracks);
  const out: PlanResult[] = [];
  for (const target of targets(tiers.sort(byOrder), options)) {
    let playlistId = playlists[target.slot] ?? null;
    if (playlistId && !(await yt.playlistExists(playlistId))) playlistId = null;
    const w = wanted(target, placements, byId, tracks, options.version);
    const items = playlistId ? await yt.listItems(playlistId) : [];
    out.push({ ...target, ...w, playlistId, ops: planOps(w.wanted, items, index, options) });
  }
  return out;
}

export type Progress = { done: number; total: number; current: Op | null };
export type ApplyResult = {
  added: number;
  removed: number;
  moved: number;
  created: number;
  skipped: string[];
};

/**
 * Fait les opérations retenues, dans l'ordre (retraits, puis ajouts et déplacements). S'arrête à la première erreur
 * ou quand `signal` est levé : ce qui est fait reste fait, la synchro suivante reprend de là.
 */
export async function applyPlan(
  yt: YouTubeClient,
  plans: readonly PlanResult[],
  keep: (slot: string, op: Op) => boolean,
  onProgress: (p: Progress) => void = () => {},
  signal?: AbortSignal,
): Promise<ApplyResult> {
  const result: ApplyResult = { added: 0, removed: 0, moved: 0, created: 0, skipped: [] };
  const chosen = plans.map((p) => ({ plan: p, ops: p.ops.filter((op) => keep(p.slot, op)) }));
  const total = chosen.reduce((n, c) => n + c.ops.length, 0);
  let done = 0;
  try {
    for (const { plan, ops } of chosen) {
      if (signal?.aborted) break;
      let playlistId = plan.playlistId;
      if (!playlistId && ops.some((o) => o.kind === "add")) {
        playlistId = await yt.createPlaylist(plan.title);
        await setPlaylist(plan.slot, playlistId);
        result.created++;
      }
      if (!playlistId) continue;
      for (const op of ops) {
        if (signal?.aborted) break;
        onProgress({ done, total, current: op });
        try {
          if (op.kind === "remove") {
            await yt.removeItem(op.item.itemId);
            result.removed++;
          } else if (op.kind === "move") {
            await yt.moveItem(op.item, playlistId, op.position);
            result.moved++;
          } else {
            await yt.addItem(playlistId, op.videoId, op.position);
            result.added++;
          }
        } catch (e) {
          // Une vidéo retirée de YouTube depuis la construction du catalogue : sautée, les autres passent.
          if (!(e instanceof YouTubeError && (e.status === 404 || e.reason === "videoNotFound"))) throw e;
          result.skipped.push(op.themeId ?? "");
        }
        done++;
      }
    }
  } finally {
    onProgress({ done, total, current: null });
    if (result.added + result.removed + result.moved + result.created > 0) {
      await pushHistory({
        at: Date.now(),
        added: result.added,
        removed: result.removed,
        moved: result.moved,
        ...(result.created ? { created: true } : {}),
      });
    }
    const inPlaylists = plans.flatMap((p) => p.wanted.map((w) => w.themeId));
    await setSynced(inPlaylists.filter((id) => !result.skipped.includes(id)));
  }
  return result;
}

export const playlistUrl = (id: string) =>
  `https://music.youtube.com/playlist?list=${encodeURIComponent(id)}`;

/** Les playlists qui contiennent déjà l'opening, dans l'une ou l'autre version. */
export async function playlistsWith(
  yt: YouTubeClient,
  playlistIds: readonly string[],
  theme: Theme,
  track?: Track,
): Promise<Set<string>> {
  const videos = videosOf(theme, track);
  const has = new Set<string>();
  for (const id of playlistIds) if ((await yt.itemsOf(id, videos)).length) has.add(id);
  return has;
}

/** Ajoute l'opening aux playlists (une deuxième fois à celles de `again`) ; renvoie de quoi annuler (élément par playlist). */
export async function addToPlaylists(
  yt: YouTubeClient,
  theme: Theme,
  version: Version,
  playlistIds: readonly string[],
  again: readonly string[] = [],
): Promise<{ playlistId: string; itemId: string }[]> {
  const videoId = videoFor(theme, { version }, version);
  if (!videoId) return [];
  const added: { playlistId: string; itemId: string }[] = [];
  for (const playlistId of playlistIds) {
    // Vérifié juste avant : jamais de doublon sans l'avoir demandé, même si la popup est restée ouverte.
    if (!again.includes(playlistId) && (await yt.itemsOf(playlistId, videosOf(theme))).length) continue;
    added.push({ playlistId, itemId: await yt.addItem(playlistId, videoId) });
  }
  return added;
}
