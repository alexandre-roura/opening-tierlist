import { db, type SettingRow } from "../db/db";
import type { Mode } from "../player/clip";

export const CLIP_LENS = [15, 20, 25, 30] as const;
export type ClipLen = (typeof CLIP_LENS)[number];
export const START_MODES = ["intro", "clip", "full"] as const satisfies readonly Mode[];

export type Settings = { clipLen: ClipLen; startMode: Mode };
export const DEFAULT_SETTINGS: Settings = { clipLen: 25, startMode: "clip" };

/** Builds the settings from stored rows; missing or invalid values fall back to the default. */
export function readSettings(rows: SettingRow[]): Settings {
  const value = (key: string) => rows.find((r) => r.key === key)?.value;
  const clipLen = value("clipLen");
  const startMode = value("startMode");
  return {
    clipLen: CLIP_LENS.find((n) => n === clipLen) ?? DEFAULT_SETTINGS.clipLen,
    startMode: START_MODES.find((m) => m === startMode) ?? DEFAULT_SETTINGS.startMode,
  };
}

export async function saveSetting<K extends keyof Settings>(key: K, value: Settings[K]): Promise<void> {
  await db.settings.put({ key, value });
}
