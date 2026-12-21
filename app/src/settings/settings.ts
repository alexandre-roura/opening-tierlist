import type { UnseenSeries } from "../catalog/pool";
import { db, type SettingRow } from "../db/db";
import type { Mode } from "../player/clip";
import { DEFAULT_SOUND, readSound, type Sound } from "../player/sound";

export const CLIP_LENS = [15, 20, 25, 30] as const;
export type ClipLen = (typeof CLIP_LENS)[number];
export const START_MODES = ["intro", "clip", "full"] as const satisfies readonly Mode[];

export const UNSEEN_CHOICES = ["all", "classics"] as const satisfies readonly UnseenSeries[];

export type Settings = { clipLen: ClipLen; startMode: Mode; sound: Sound; unseen: UnseenSeries };
export const DEFAULT_SETTINGS: Settings = {
  clipLen: 25,
  startMode: "clip",
  sound: DEFAULT_SOUND,
  unseen: "classics",
};

/** Builds the settings from stored rows; missing or invalid values fall back to the default. */
export function readSettings(rows: SettingRow[]): Settings {
  const value = (key: string) => rows.find((r) => r.key === key)?.value;
  const clipLen = value("clipLen");
  const startMode = value("startMode");
  const unseen = value("unseen");
  return {
    clipLen: CLIP_LENS.find((n) => n === clipLen) ?? DEFAULT_SETTINGS.clipLen,
    startMode: START_MODES.find((m) => m === startMode) ?? DEFAULT_SETTINGS.startMode,
    sound: readSound(value("sound")),
    unseen: UNSEEN_CHOICES.find((u) => u === unseen) ?? DEFAULT_SETTINGS.unseen,
  };
}

export async function saveSetting<K extends keyof Settings>(key: K, value: Settings[K]): Promise<void> {
  await db.settings.put({ key, value });
}

/**
 * The write of a page being left: its transaction is opened, filled and committed before this returns. A Dexie `put`
 * commits only once its answer is back, which a page going away never sees: the browser then drops it.
 */
export function saveSettingNow<K extends keyof Settings>(key: K, value: Settings[K]): void {
  try {
    const tx = db.backendDB().transaction("settings", "readwrite");
    tx.objectStore("settings").put({ key, value });
    tx.commit?.();
  } catch (error) {
    console.error(error);
  }
}
