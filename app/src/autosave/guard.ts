import { type Backup, parseBackup } from "../db/backup";

/** Tables that shrink on their own during a game: losing their rows is not losing data. */
const VOLATILE = new Set(["history", "skipped"]);
/** Rows our own last save may lose in one go (a few undos between two saves) before we ask. */
const MAX_LOSS = 4;

type Row = { themeId?: unknown; id?: unknown; key?: unknown };

function keysOf(rows: unknown): Set<string> {
  if (!Array.isArray(rows)) return new Set();
  return new Set(rows.map((r: Row) => JSON.stringify(r?.themeId ?? r?.id ?? r?.key ?? r)));
}

/** Rows of `file` absent from `next`, whatever the table: one added to the export later is covered as is. */
export function lostRows(file: Backup, next: Backup): number {
  const after = next as unknown as Record<string, unknown>;
  let lost = 0;
  for (const [table, rows] of Object.entries(file)) {
    if (VOLATILE.has(table)) continue;
    const kept = keysOf(after[table]);
    for (const key of keysOf(rows)) if (!kept.has(key)) lost++;
  }
  return lost;
}

export type Verdict =
  | { kind: "write" }
  /** The file already holds this data, saved at `exportedAt`. */
  | { kind: "same"; exportedAt: string }
  /** Writing would lose data; the number of ranked openings on each side. */
  | { kind: "fuller"; inFile: number; here: number }
  /** Not a backup of this app. */
  | { kind: "unknown" };

const content = (b: Backup) => JSON.stringify({ ...b, exportedAt: "" });

/**
 * What to do with the chosen file, whose content is `text`. `lastSaved` is the `exportedAt` of our last save: any
 * other file content comes from elsewhere (just chosen, or written by another browser) and may not lose one row.
 */
export function judge(text: string, next: Backup, lastSaved: string | null): Verdict {
  if (text.trim() === "") return { kind: "write" };
  const file = parseBackup(text);
  if (!file) return { kind: "unknown" };
  if (content(file) === content(next)) return { kind: "same", exportedAt: file.exportedAt };
  const lost = lostRows(file, next);
  const inFile = file.placements.length;
  const here = next.placements.length;
  const emptied = here === 0 && inFile > 1;
  if (emptied || lost > (file.exportedAt === lastSaved ? MAX_LOSS : 0))
    return { kind: "fuller", inFile, here };
  return { kind: "write" };
}
