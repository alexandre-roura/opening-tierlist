import type { Theme } from "../catalog/types";
import type { Placement } from "../db/db";
import { byOrder } from "../domain/order";
import type { TierDef } from "../domain/tiers";
import type { PlaylistItem } from "./api";
import { sentTiers, type Track, type Version, videoFor, videosOf, type YtOptions } from "./store";

/** Un opening voulu dans une playlist, à sa place. */
export type Want = { themeId: string; videoId: string; tier: string };
export type Op =
  | { kind: "add"; themeId: string; videoId: string; tier: string; position?: number }
  | { kind: "move"; themeId: string; item: PlaylistItem; from: number; position: number }
  | { kind: "remove"; themeId: string | null; item: PlaylistItem; reason: "demoted" | "duplicate" };
/** Une playlist cible : `slot` vaut `all` (playlist unique) ou l'id d'un tier. */
export type Target = { slot: string; title: string; tiers: string[] };
export type SlotPlan = Target & { wanted: Want[]; ops: Op[]; missing: string[] };

/** Les playlists à remplir : une seule, ou une par tier envoyé. */
export function targets(tiers: readonly TierDef[], options: YtOptions): Target[] {
  const sent = sentTiers(
    options,
    tiers.map((t) => t.id),
  );
  const label = (id: string) => tiers.find((t) => t.id === id)?.label ?? id;
  if (options.perTier) return sent.map((id) => ({ slot: id, title: `Openings ${label(id)}`, tiers: [id] }));
  return [{ slot: "all", title: `Openings ${sent.map(label).join("/")}`, tiers: sent }];
}

/** Les openings voulus dans une playlist, du meilleur tier au moins bon, dans l'ordre du tier. */
export function wanted(
  target: Target,
  placements: readonly Placement[],
  byId: ReadonlyMap<string, Theme>,
  tracks: Readonly<Record<string, Track>>,
  version: Version,
): { wanted: Want[]; missing: string[] } {
  const out: Want[] = [];
  const missing: string[] = [];
  const seen = new Set<string>();
  for (const tier of target.tiers) {
    for (const p of placements.filter((x) => x.tier === tier).sort(byOrder)) {
      const videoId = videoFor(byId.get(p.themeId), tracks[p.themeId], version);
      if (!videoId) missing.push(p.themeId);
      else if (!seen.has(videoId)) {
        seen.add(videoId);
        out.push({ themeId: p.themeId, videoId, tier });
      }
    }
  }
  return { wanted: out, missing };
}

/**
 * Ce qu'il faut faire sur une playlist pour qu'elle contienne `want`, dans cet ordre si `keepOrder`. Un opening déjà
 * présent, dans une version ou l'autre, n'est jamais ajouté une seconde fois. Seules les vidéos du catalogue sont
 * retirées : une chanson ajoutée à la main reste, après les openings.
 */
export function planOps(
  want: readonly Want[],
  items: readonly PlaylistItem[],
  themeOfVideo: ReadonlyMap<string, string>,
  opts: { keepOrder: boolean; removeDemoted: boolean },
): Op[] {
  const wantedThemes = new Set(want.map((w) => w.themeId));
  const kept = new Map<string, PlaylistItem>();
  const ops: Op[] = [];
  const sim: PlaylistItem[] = [];
  for (const item of items) {
    const themeId = themeOfVideo.get(item.videoId) ?? null;
    if (themeId === null) {
      sim.push(item);
    } else if (kept.has(themeId)) {
      ops.push({ kind: "remove", themeId, item, reason: "duplicate" });
    } else if (wantedThemes.has(themeId) || !opts.removeDemoted) {
      kept.set(themeId, item);
      sim.push(item);
    } else {
      ops.push({ kind: "remove", themeId, item, reason: "demoted" });
    }
  }
  const from = new Map(items.map((it, i) => [it.itemId, i]));
  if (!opts.keepOrder) {
    for (const w of want) if (!kept.has(w.themeId)) ops.push({ kind: "add", ...w });
    return ops;
  }
  want.forEach((w, i) => {
    const item = kept.get(w.themeId);
    if (!item) {
      ops.push({ kind: "add", ...w, position: i });
      sim.splice(i, 0, { itemId: `new:${w.themeId}`, videoId: w.videoId, position: i });
      return;
    }
    const at = sim.indexOf(item);
    if (at === i) return;
    ops.push({ kind: "move", themeId: w.themeId, item, from: from.get(item.itemId) ?? at, position: i });
    sim.splice(at, 1);
    sim.splice(i, 0, item);
  });
  return ops;
}

/** Vidéo → opening, pour tout le catalogue (les deux versions et les vidéos collées). */
export function videoIndex(
  themes: readonly Theme[],
  tracks: Readonly<Record<string, Track>>,
): Map<string, string> {
  const map = new Map<string, string>();
  for (const t of themes) for (const v of videosOf(t, tracks[t.id])) map.set(v, t.id);
  return map;
}

/** Ce que coûte une liste d'opérations en quota (une écriture = 50). */
export const opsCost = (ops: readonly Op[]) => ops.length * 50;
