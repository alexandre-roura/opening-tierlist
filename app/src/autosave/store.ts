import Dexie, { type EntityTable } from "dexie";
import type { FileHandle } from "./file";

/** The chosen file. One row, replaced when another file is chosen. */
export type Target = {
  key: "file";
  /** Changes with each choice, so a save still running for the previous file cannot mark the new one. */
  pick: string;
  handle: FileHandle;
  name: string;
  /** `exportedAt` of the last save known to be in the file. */
  exportedAt: string | null;
};

// Its own database: the handle only means something in this browser, so it stays out of the app's tables, hence
// out of every export, and « Tout effacer » or an import leave it alone.
class AutosaveDB extends Dexie {
  target!: EntityTable<Target, "key">;
  constructor() {
    super("opening-tierlist-autosave");
    this.version(1).stores({ target: "key" });
  }
}

const db = new AutosaveDB();

export const getTarget = () => db.target.get("file");

export async function setTarget(handle: FileHandle): Promise<void> {
  const pick = crypto.randomUUID();
  await db.target.put({ key: "file", pick, handle, name: handle.name, exportedAt: null });
}

export async function markSaved(pick: string, exportedAt: string): Promise<void> {
  await db.target
    .where("key")
    .equals("file")
    .and((t) => t.pick === pick)
    .modify({ exportedAt });
}

export const clearTarget = () => db.target.clear();
