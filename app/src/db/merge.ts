import { type MergeResult, mergeBackup } from "../domain/merge";
import { ensureCurrent, getCatalog } from "./actions";
import { type Backup, type Before, readBefore, restoreBackup } from "./backup";
import { db } from "./db";

/**
 * Merges `other` into the database (rules: `mergeBackup`); snapshot and writing share one transaction. Resolves to
 * the state before, for « Annuler », and to what changed. Nothing new in `other`: nothing is written.
 */
export function mergeWithBackup(other: Backup): Promise<{ before: Before; result: MergeResult }> {
  return db.transaction("rw", db.tables, async () => {
    const before = await readBefore();
    const result = mergeBackup(before, other, { aliases: getCatalog().aliases });
    if (result.changed) {
      await restoreBackup(result.backup);
      // The other side may have ranked the opening being played: the next one is drawn.
      await ensureCurrent();
    }
    return { before, result };
  });
}
