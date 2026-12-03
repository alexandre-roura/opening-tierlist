import { db } from "../db/db";
import { initialUiState, useUi } from "../state/ui";

/** Dev only: wipes IndexedDB (placements, history, skipped, queue, settings) and resets UI state. */
export async function resetLocalData(): Promise<void> {
  await db.delete();
  await db.open();
  useUi.setState(initialUiState);
}
