import { liveQuery, type Subscription } from "dexie";
import { create } from "zustand";
import { backupFileName, exportBackup, parseBackup } from "../db/backup";
import { importBackup } from "../game/commands";
import { useUi } from "../state/ui";
import { canAutosave, createFile, type FileHandle, openFile, READ_WRITE, saveTo } from "./file";
import { createSaver, type Status } from "./saver";
import { clearTarget, getTarget, markSaved, setTarget } from "./store";

export const useAutosave = create<{ status: Status }>(() => ({ status: { kind: "off" } }));

const saver = createSaver({
  target: getTarget,
  read: exportBackup,
  save: saveTo,
  markSaved,
  lock: async (fn) => navigator.locks.request("opening-tierlist-autosave", fn),
  onStatus: (status) => useAutosave.setState({ status }),
});

/** Once, at launch: follows the chosen file and, while there is one, every table of the export. */
export function startAutosave(): void {
  if (!canAutosave()) return;
  let data: Subscription | null = null;
  let pick: string | null = null;

  const watchData = () => {
    let first = true;
    // `exportBackup` itself is what is observed: a table added to the export is followed without a change here.
    data = liveQuery(() => exportBackup()).subscribe({
      next: () => {
        // The first result only says that the watch is on: whatever changed while the app was closed is saved now.
        if (first) void saver.flush();
        else saver.changed();
        first = false;
      },
      error: console.error,
    });
  };

  liveQuery(getTarget).subscribe({
    next: (target) => {
      const chosen = target?.pick ?? null;
      if (chosen !== pick) {
        pick = chosen;
        if (chosen && !data) watchData();
        else void saver.flush();
        if (!chosen) {
          data?.unsubscribe();
          data = null;
        }
      } else saver.recheck();
    },
    error: console.error,
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") saver.hurry();
    else saver.recheck();
  });
  window.addEventListener("focus", () => saver.recheck());
}

const toast = (text: string) => useUi.getState().showToast(text, false);
const UNREADABLE = "Fichier inaccessible";
const UNRECOGNIZED = "Fichier non reconnu";

async function choose(ask: () => Promise<FileHandle | undefined>): Promise<void> {
  try {
    const handle = await ask();
    if (!handle) return;
    // Asked now, while the choice still counts as a user gesture; refused, the saves start paused.
    await handle.requestPermission(READ_WRITE).catch(() => {});
    const text = await (await handle.getFile()).text();
    if (text.trim() !== "" && !parseBackup(text)) toast(UNRECOGNIZED);
    else await setTarget(handle);
  } catch (e) {
    // The picker was closed.
    if ((e as Error).name === "AbortError") return;
    console.error(e);
    toast(UNREADABLE);
  }
}

// Dated, like an export: the suggested name rarely meets an existing file, which the browser would empty.
export const chooseNewFile = () =>
  choose(() => createFile(backupFileName(new Date()).replace("tierlist-", "tierlist-auto-")));

export const chooseExistingFile = () => choose(openFile);

export const stopAutosave = () => clearTarget();

/** Must run in a click: the browser shows its permission prompt. */
export async function resumeAutosave(): Promise<void> {
  const target = await getTarget();
  await target?.handle.requestPermission(READ_WRITE).catch(console.error);
  await saver.flush();
}

export const retryAutosave = () => saver.flush();

/** The app's data replaces the file's, even if the file has more. */
export const replaceFile = () => saver.flush(true);

/** The file's data replaces the app's: an ordinary import, with its « Annuler ». */
export async function restoreFromFile(): Promise<void> {
  try {
    const file = await (await getTarget())?.handle.getFile();
    const backup = file && parseBackup(await file.text());
    if (backup) await importBackup(backup);
    else toast(UNRECOGNIZED);
  } catch (e) {
    console.error(e);
    toast(UNREADABLE);
  }
}
