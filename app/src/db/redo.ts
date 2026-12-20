import type { DuelState } from "../domain/duel";
import type { QueueState, SkipEntry } from "../domain/queue";
import { db, type HistoryEntry, type Placement } from "./db";

/** An undone action, and what it had written, read just before its undo. */
export type RedoEntry = {
  entry: HistoryEntry;
  /** Where its openings were after it. */
  placements: Placement[];
  skipped: SkipEntry | null;
  /** Null for a move or a tier deletion, which leave it as it is. */
  queue: QueueState | null;
  /** The state of the tier's duels after it (a duel only). */
  duel?: DuelState | null;
};

// One row of `meta`, the last undone action at the end: it goes with the queue when the progress is cleared, and
// stays out of the exported file (backup.ts reads the row « queue » alone).
const KEY = "redo";
const meta = () => db.table<{ key: string; value: RedoEntry[] }, string>("meta");

export async function readRedo(): Promise<RedoEntry[]> {
  return (await meta().get(KEY))?.value ?? [];
}

export async function writeRedo(stack: RedoEntry[]): Promise<void> {
  if (stack.length > 0) await meta().put({ key: KEY, value: stack });
  else await meta().delete(KEY);
}

/** Every opening the stack names, the ones it would make current included. */
export function redoIds(stack: readonly RedoEntry[]): string[] {
  return stack.flatMap(({ entry, placements, queue }) => [
    ...("themeId" in entry ? [entry.themeId] : []),
    ...placements.map((p) => p.themeId),
    ...(queue?.current ? [queue.current] : []),
  ]);
}
