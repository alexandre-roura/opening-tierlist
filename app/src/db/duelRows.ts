import type { Table } from "dexie";
import { type DuelState, isDuelState } from "../domain/duel";
import type { Tier } from "../domain/tiers";
import { db } from "./db";

/**
 * The duels' states live in `meta`, one row per tier (`duel:<tier id>`), next to the queue: they are progress, and
 * « Tout effacer » clears them with it. `MetaRow` only describes the queue's row, hence this view of the table.
 */
export type DuelRow = { key: string; value: DuelState };

const PREFIX = "duel:";
const rows = () => db.meta as unknown as Table<DuelRow, string>;

export async function readDuel(tier: Tier): Promise<DuelState | null> {
  return (await rows().get(PREFIX + tier))?.value ?? null;
}

/** Writes a tier's duel; null removes it. */
export async function writeDuel(tier: Tier, state: DuelState | null): Promise<void> {
  if (state) await rows().put({ key: PREFIX + tier, value: state });
  else await rows().delete(PREFIX + tier);
}

export const allDuels = (): Promise<DuelRow[]> => rows().where("key").startsWith(PREFIX).toArray();
export const putDuels = (duels: DuelRow[]) => rows().bulkPut(duels);

export function isDuelRow(v: unknown): v is DuelRow {
  if (typeof v !== "object" || v === null) return false;
  const { key, value } = v as Record<string, unknown>;
  return typeof key === "string" && key.startsWith(PREFIX) && isDuelState(value);
}
