import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/db";
import { type HistoryItem, KEYS, readOptions, readQuota, type Track, type YtOptions } from "./store";

export type YtData = {
  options: YtOptions;
  playlists: Record<string, string>;
  tracks: Record<string, Track>;
  bookmarks: Record<string, number>;
  history: HistoryItem[];
  quota: number;
  synced: string[];
};

/** Tout ce que la page YouTube Music lit de la base, en direct. */
export function useYtData(): YtData | undefined {
  return useLiveQuery(async () => {
    const rows = await db.settings.bulkGet(Object.values(KEYS));
    const value = (key: string) => rows.find((r) => r?.key === key)?.value;
    const map = (value(KEYS.playlists) as Record<string, string> | undefined) ?? {};
    const legacy = value(KEYS.legacyPlaylist);
    return {
      options: readOptions(value(KEYS.options)),
      playlists: typeof legacy === "string" && !map.all ? { ...map, all: legacy } : map,
      tracks: (value(KEYS.tracks) as Record<string, Track> | undefined) ?? {},
      bookmarks: (value(KEYS.bookmarks) as Record<string, number> | undefined) ?? {},
      history: (value(KEYS.history) as HistoryItem[] | undefined) ?? [],
      quota: readQuota(value(KEYS.quota)),
      synced: (value(KEYS.synced) as string[] | undefined) ?? [],
    };
  });
}

/** L'id d'une vidéo YouTube dans un lien collé (youtu.be, watch?v=, music.youtube.com, shorts) ou l'id seul. */
export function parseVideoId(text: string): string | null {
  const t = text.trim();
  if (/^[\w-]{11}$/.test(t)) return t;
  const m = t.match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([\w-]{11})/);
  return m?.[1] ?? null;
}
