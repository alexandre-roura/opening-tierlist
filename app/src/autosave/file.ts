import type { Backup } from "../db/backup";
import { judge } from "./guard";

// Chromium only, so not in TypeScript's DOM types.
type Access = { mode: "read" | "readwrite" };
export type FileHandle = FileSystemFileHandle & {
  queryPermission(a: Access): Promise<PermissionState>;
  requestPermission(a: Access): Promise<PermissionState>;
};
type PickerOptions = { id: string; types: { description: string; accept: Record<string, string[]> }[] };
type Pickers = {
  showSaveFilePicker(o: PickerOptions & { suggestedName: string }): Promise<FileHandle>;
  showOpenFilePicker(o: PickerOptions): Promise<FileHandle[]>;
};

const pickers = () => globalThis as unknown as Pickers;
const PICKER: PickerOptions = {
  id: "sauvegarde",
  types: [{ description: "Sauvegarde", accept: { "application/json": [".json"] } }],
};
export const READ_WRITE: Access = { mode: "readwrite" };

/** Chrome and Edge on a computer. Elsewhere the manual export stays the only way. */
export function canAutosave(): boolean {
  return "showSaveFilePicker" in globalThis && !/Android/i.test(navigator.userAgent);
}

/** The browser empties an existing file chosen here: hence `openFile` for one that already holds a backup. */
export const createFile = (suggestedName: string) =>
  pickers().showSaveFilePicker({ ...PICKER, suggestedName });

export const openFile = async () => (await pickers().showOpenFilePicker(PICKER))[0];

export type SaveResult =
  | { kind: "ok"; exportedAt: string }
  /** The browser wants a click before it lets the app write again. */
  | { kind: "permission" }
  | { kind: "fuller"; inFile: number; here: number }
  | { kind: "unknown" }
  | { kind: "missing" }
  /** Locked file, full disk…: tried again later. */
  | { kind: "failed" };

const isError = (e: unknown, name: string) => (e as { name?: unknown } | null)?.name === name;

/**
 * Saves `next` in the file, unless it would lose data (`force` skips that check). The browser writes to a temporary
 * file that replaces the real one at `close()`: on any error before that, the file keeps its last good content.
 */
export async function saveTo(
  handle: FileHandle,
  next: Backup,
  lastSaved: string | null,
  force = false,
): Promise<SaveResult> {
  try {
    if ((await handle.queryPermission(READ_WRITE)) !== "granted") return { kind: "permission" };
    const before = await handle.getFile();
    if (!force) {
      const verdict = judge(await before.text(), next, lastSaved);
      if (verdict.kind === "same") return { kind: "ok", exportedAt: verdict.exportedAt };
      if (verdict.kind !== "write") return verdict;
    }
    // Same text as « Exporter ».
    const blob = new Blob([JSON.stringify(next, null, 2)], { type: "application/json" });
    const writable = await handle.createWritable();
    try {
      await writable.write(blob);
      await writable.close();
    } catch (e) {
      await writable.abort().catch(() => {});
      throw e;
    }
    if ((await handle.getFile()).size !== blob.size) return { kind: "failed" };
    return { kind: "ok", exportedAt: next.exportedAt };
  } catch (e) {
    if (isError(e, "NotFoundError")) return { kind: "missing" };
    if (isError(e, "NotAllowedError")) return { kind: "permission" };
    console.error(e);
    return { kind: "failed" };
  }
}
