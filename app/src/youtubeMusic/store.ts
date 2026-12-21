import { useEffect, useState } from "react";
import type { Theme } from "../catalog/types";
import { db } from "../db/db";

/** « 1:30 » : le clip de l'anime (version TV) ; « Complète » : la chanson entière. */
export type Version = "tv" | "full";
export type YtOptions = {
  /** Ids des tiers envoyés vers YouTube Music. */
  tiers: string[] | null;
  /** Une playlist par tier plutôt qu'une seule. */
  perTier: boolean;
  version: Version;
  /** Ordre de la playlist : celui de la tier list. */
  keepOrder: boolean;
  /** Après chaque classement dans un tier envoyé, ajoute l'opening (si Google est déjà connecté). */
  autoSync: boolean;
  /** Retire de la playlist les openings qui ne sont plus dans un tier envoyé. */
  removeDemoted: boolean;
  /** Montre l'aperçu avant chaque synchro. */
  alwaysPreview: boolean;
  /** Chaîne du compte Google de la synchro (sinon le premier connecté). */
  account?: string;
};
/** Choix d'un opening : sa version, ou une vidéo collée à la main. */
export type Track = { version?: Version; custom?: string };
export type HistoryItem = { at: number; added: number; removed: number; moved: number; created?: boolean };

export const DEFAULT_OPTIONS: YtOptions = {
  tiers: null,
  perTier: false,
  version: "tv",
  keepOrder: true,
  autoSync: false,
  removeDemoted: true,
  alwaysPreview: true,
};

export const KEYS = {
  options: "ytOptions",
  /** Playlist unique (`all`) ou une par tier (id du tier) → id de la playlist YouTube. */
  playlists: "ytPlaylists",
  /** Ancienne clé de la v1 : une seule playlist. */
  legacyPlaylist: "ytPlaylist",
  tracks: "ytTracks",
  bookmarks: "bookmarks",
  history: "ytHistory",
  quota: "ytQuota",
  /** Openings vus dans une playlist envoyée à la dernière synchro (badge de la Liste). */
  synced: "ytSynced",
} as const;

const HISTORY_MAX = 10;

async function read<T>(key: string): Promise<T | undefined> {
  return (await db.settings.get(key))?.value as T | undefined;
}

export function readOptions(value: unknown): YtOptions {
  const v = (value ?? {}) as Partial<YtOptions>;
  return {
    tiers: Array.isArray(v.tiers) ? v.tiers.filter((t) => typeof t === "string") : DEFAULT_OPTIONS.tiers,
    perTier: v.perTier === true,
    version: v.version === "full" ? "full" : "tv",
    keepOrder: v.keepOrder !== false,
    autoSync: v.autoSync === true,
    removeDemoted: v.removeDemoted !== false,
    alwaysPreview: v.alwaysPreview !== false,
    ...(typeof v.account === "string" ? { account: v.account } : {}),
  };
}

export async function getOptions(): Promise<YtOptions> {
  return readOptions(await read(KEYS.options));
}

export async function setOptions(patch: Partial<YtOptions>): Promise<void> {
  await db.transaction("rw", db.settings, async () => {
    await db.settings.put({ key: KEYS.options, value: { ...(await getOptions()), ...patch } });
  });
}

/** Tiers envoyés : ceux des options, sinon les deux premiers (S et A). */
export function sentTiers(options: YtOptions, tierIds: readonly string[]): string[] {
  const chosen = options.tiers?.filter((t) => tierIds.includes(t));
  return chosen?.length ? tierIds.filter((t) => chosen.includes(t)) : tierIds.slice(0, 2);
}

export async function getPlaylists(): Promise<Record<string, string>> {
  const map = (await read<Record<string, string>>(KEYS.playlists)) ?? {};
  const legacy = await read<string>(KEYS.legacyPlaylist);
  return legacy && !map.all ? { ...map, all: legacy } : map;
}

export async function setPlaylist(slot: string, id: string | null): Promise<void> {
  await db.transaction("rw", db.settings, async () => {
    const map = { ...(await getPlaylists()) };
    if (id) map[slot] = id;
    else delete map[slot];
    await db.settings.put({ key: KEYS.playlists, value: map });
    await db.settings.delete(KEYS.legacyPlaylist);
  });
}

export async function getTracks(): Promise<Record<string, Track>> {
  return (await read<Record<string, Track>>(KEYS.tracks)) ?? {};
}

export async function setTrack(themeId: string, track: Track): Promise<void> {
  await db.transaction("rw", db.settings, async () => {
    const all = await getTracks();
    await db.settings.put({ key: KEYS.tracks, value: { ...all, [themeId]: { ...all[themeId], ...track } } });
  });
}

/** La vidéo à envoyer pour un opening : une vidéo collée, sinon la version choisie (ou l'autre si elle manque). */
export function videoFor(
  theme: Theme | undefined,
  track: Track | undefined,
  fallback: Version,
): string | null {
  if (!theme) return null;
  if (track?.custom) return track.custom;
  const version = track?.version ?? fallback;
  const tv = theme.video.youtube;
  const full = theme.video.youtubeFull;
  return (version === "full" ? (full ?? tv) : (tv ?? full)) ?? null;
}

/** Les deux vidéos d'un opening (et une vidéo collée) : sert à repérer un doublon, quelle que soit la version. */
export function videosOf(theme: Theme | undefined, track?: Track): string[] {
  if (!theme) return [];
  return [theme.video.youtube, theme.video.youtubeFull, track?.custom].filter((v): v is string => !!v);
}

export async function getBookmarks(): Promise<Record<string, number>> {
  return (await read<Record<string, number>>(KEYS.bookmarks)) ?? {};
}

const bookmarkListeners = new Set<() => void>();

/** Met ou enlève le signet ; renvoie l'état après. */
export async function toggleBookmark(themeId: string, now = Date.now()): Promise<boolean> {
  const on = await db.transaction("rw", db.settings, async () => {
    const all = { ...(await getBookmarks()) };
    const on = !(themeId in all);
    if (on) all[themeId] = now;
    else delete all[themeId];
    await db.settings.put({ key: KEYS.bookmarks, value: all });
    return on;
  });
  for (const l of bookmarkListeners) l();
  return on;
}

/** L'opening est-il en signet, `undefined` le temps de le lire (relu à chaque changement de signet fait par l'app). */
export function useBookmarked(themeId: string): boolean | undefined {
  const [read, setRead] = useState<{ themeId: string; on: boolean } | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      void getBookmarks()
        .then((all) => alive && setRead({ themeId, on: themeId in all }))
        .catch(() => {});
    load();
    bookmarkListeners.add(load);
    return () => {
      alive = false;
      bookmarkListeners.delete(load);
    };
  }, [themeId]);
  return read?.themeId === themeId ? read.on : undefined;
}

export async function pushHistory(item: HistoryItem): Promise<void> {
  await db.transaction("rw", db.settings, async () => {
    const list = (await read<HistoryItem[]>(KEYS.history)) ?? [];
    await db.settings.put({ key: KEYS.history, value: [item, ...list].slice(0, HISTORY_MAX) });
  });
}

/** Le jour du quota YouTube : il repart à minuit, heure du Pacifique. */
export function quotaDay(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(now);
}

export const QUOTA_LIMIT = 10_000;

export function readQuota(value: unknown, now = new Date()): number {
  const v = value as { day?: string; used?: number } | undefined;
  return v?.day === quotaDay(now) && typeof v.used === "number" ? v.used : 0;
}

export async function spendQuota(units: number, now = new Date()): Promise<void> {
  await db.transaction("rw", db.settings, async () => {
    const used = readQuota(await read(KEYS.quota), now);
    await db.settings.put({ key: KEYS.quota, value: { day: quotaDay(now), used: used + units } });
  });
}

export async function setSynced(themeIds: string[]): Promise<void> {
  await db.settings.put({ key: KEYS.synced, value: themeIds });
}
