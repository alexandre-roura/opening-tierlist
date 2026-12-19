import { db, type Report, type ReportType } from "./db";

const key = (themeId: string, type: ReportType): [string, ReportType] => [themeId, type];

/** Enregistre un signalement ; il remplace celui du même opening et du même type. */
export async function putReport(report: Report): Promise<void> {
  await db.reports.put(report);
}

/** Signale, ou retire le signalement déjà là. Renvoie l'état après et de quoi revenir en arrière. */
export function toggleReport(
  themeId: string,
  type: ReportType,
  source?: string,
  at = Date.now(),
): Promise<{ on: boolean; undo: () => Promise<void> }> {
  return db.transaction("rw", db.reports, async () => {
    const before = await db.reports.get(key(themeId, type));
    if (before) {
      await db.reports.delete(key(themeId, type));
      return { on: false, undo: () => putReport(before) };
    }
    await db.reports.put({ themeId, type, at, auto: false, ...(source ? { source } : {}) });
    return { on: true, undo: () => db.reports.delete(key(themeId, type)) };
  });
}
