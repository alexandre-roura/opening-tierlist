import { deleteTier, getCatalog, move, rank, redo, skip, undo } from "../db/actions";
import {
  type Backup,
  type Before,
  replaceWithBackup,
  restoreBackup,
  restoreProgress,
  wipeProgress,
} from "../db/backup";
import { db } from "../db/db";
import { mergeWithBackup } from "../db/merge";
import type { MergeResult } from "../domain/merge";
import type { Tier } from "../domain/tiers";
import { LONG_TOAST_MS, useUi } from "../state/ui";

// One path for drag-and-drop, tier-letter clicks and keyboard shortcuts: same db action, same toast,
// same undo. Commands run one after another so a burst of keys never ranks the same theme twice.
let chain: Promise<unknown> = Promise.resolve();

function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn);
  chain = run.catch(() => undefined);
  return run;
}

async function currentId(): Promise<string | null> {
  return (await db.meta.get("queue"))?.value.current ?? null;
}

async function songOf(themeId: string): Promise<string> {
  const theme = getCatalog().byId.get(themeId);
  if (theme) return theme.song.title;
  return (await db.placements.get(themeId))?.snapshot.song ?? themeId;
}

async function labelOf(tier: Tier): Promise<string> {
  return (await db.tiers.get(tier))?.label ?? tier;
}

const ui = () => useUi.getState();

/**
 * Ranks the opening being played; `index` omitted = end of the tier. With `expectedId`, it is a no-op (no
 * toast) unless that theme is still the current one: an action never lands on an opening the user never heard.
 * Resolves to whether something was ranked.
 */
export function rankCurrent(tier: Tier, index?: number, expectedId?: string): Promise<boolean> {
  return serial(async () => {
    const id = await currentId();
    if (!id || (expectedId !== undefined && id !== expectedId)) return false;
    const song = await songOf(id);
    const label = await labelOf(tier);
    await rank(id, tier, index);
    ui().markFresh(id);
    ui().showToast(`« ${song} » en ${label}`);
    return true;
  });
}

export function moveTile(themeId: string, tier: Tier, index: number): Promise<boolean> {
  return serial(async () => {
    const song = await songOf(themeId);
    const label = await labelOf(tier);
    if (!(await move(themeId, tier, index))) return false;
    ui().markFresh(themeId);
    ui().showToast(`« ${song} » déplacé en ${label}`);
    return true;
  });
}

/**
 * Moves the opening being replayed (`index` omitted = end of the tier). A replay never ranks nor skips the current
 * opening. With `expectedId`, a no-op (no toast) unless that theme is still the one replayed; and once its
 * placement is gone (Annuler), nothing moves.
 */
export function moveReplayed(tier: Tier, index?: number, expectedId?: string): Promise<boolean> {
  return serial(async () => {
    const id = ui().replay?.themeId;
    if (!id || (expectedId !== undefined && id !== expectedId)) return false;
    const placed = await db.placements.get(id);
    if (!placed) return false;
    const song = await songOf(id);
    const label = await labelOf(tier);
    const inTier = await db.placements.where("tier").equals(tier).sortBy("order");
    // Its own tier, already last: nothing to move (no write, no undo entry, no toast).
    if (index === undefined && inTier.at(-1)?.themeId === id) return false;
    const end = inTier.length - (placed.tier === tier ? 1 : 0);
    if (!(await move(id, tier, index ?? end))) return false;
    ui().markFresh(id);
    ui().showToast(`« ${song} » déplacé en ${label}`);
    return true;
  });
}

/** Skips the current opening; with `expectedId`, only if that theme is still the current one. */
export function skipCurrent(expectedId?: string): Promise<boolean> {
  return serial(async () => {
    const id = await currentId();
    if (!id || (expectedId !== undefined && id !== expectedId)) return false;
    const song = await songOf(id);
    await skip(id);
    ui().showToast(`« ${song} » passé`);
    return true;
  });
}

/** Deletes a tier (its tiles go to a neighbour) with an undoable toast. */
export function removeTier(tier: Tier): Promise<void> {
  return serial(async () => {
    const label = await labelOf(tier);
    await deleteTier(tier);
    ui().showToast(`Tier « ${label} » supprimé`);
  });
}

export function undoLast(): Promise<void> {
  return serial(async () => {
    const undone = await undo();
    if (undone) ui().showRedoToast("Annulé");
  });
}

export function redoLast(): Promise<void> {
  return serial(async () => {
    const redone = await redo();
    if (!redone) return;
    if (redone.kind === "rank" || redone.kind === "move") ui().markFresh(redone.themeId);
    ui().showToast("Rétabli");
  });
}

/** Shown when an « Annuler » fails: nothing to undo from there. */
export const UNDO_FAILED = "Annulation impossible";
export const REDO_FAILED = "Rétablissement impossible";

/**
 * « Annuler » from the toast button or Ctrl+Z: runs `onUndo` (the game's undo, or a heavy action's own); a failure
 * shows « Annulation impossible ».
 */
export function undoWithFeedback(onUndo: () => Promise<void>): void {
  onUndo().catch((e: unknown) => {
    console.error(e);
    ui().showToast(UNDO_FAILED, false);
  });
}

/** « Rétablir », from the toast button or the keyboard. */
export function redoWithFeedback(): void {
  redoLast().catch((e: unknown) => {
    console.error(e);
    ui().showToast(REDO_FAILED, false);
  });
}

// --- Whole-database actions (Paramètres): in the same chain, so a game command never runs in between. ------

/**
 * The game's memory of the opening on screen (a replay, a resume point) refers to the database as it was: once
 * the database is replaced, it goes.
 */
function forgetGameUi(): void {
  ui().endReplay({ restore: false });
  useUi.setState({ returning: null });
}

/**
 * The state before a chain of wipes and imports whose toast is still on screen. A second wipe (or import) while
 * that toast is live keeps the first snapshot: its « Annuler » goes back to before the first one, never to the
 * already emptied state. `full`: an import is in the chain, so « Annuler » puts back every table.
 */
let pending: { toastId: number; snapshot: Before; full: boolean } | null = null;

/** The snapshot to keep for a new heavy action: the pending one while its toast is still the one shown. */
function livePending(): typeof pending {
  return pending && ui().toast?.id === pending.toastId ? pending : null;
}

/** Puts back the database as it was before the chain (the « Annuler » of a wipe or an import). */
function restoreSnapshot(snapshot: Before, full: boolean): Promise<void> {
  return serial(async () => {
    pending = null;
    await (full ? restoreBackup : restoreProgress)(snapshot, snapshot.redo);
    forgetGameUi();
  });
}

function heavyToast(text: string, snapshot: Before, full: boolean): void {
  ui().showActionToast(text, () => restoreSnapshot(snapshot, full), LONG_TOAST_MS);
  pending = { toastId: ui().toast?.id ?? -1, snapshot, full };
}

/** Clears the tier list and the progress (tiers and settings stay), with an 8 s undoable toast. */
export function wipeTierList(): Promise<void> {
  return serial(async () => {
    const live = livePending();
    const before = await wipeProgress();
    forgetGameUi();
    heavyToast("Tier list effacée", live?.snapshot ?? before, live?.full ?? false);
  });
}

/** Replaces everything with `backup`, with an 8 s undoable toast. */
export function importBackup(backup: Backup): Promise<void> {
  return serial(async () => {
    const live = livePending();
    const before = await replaceWithBackup(backup);
    forgetGameUi();
    heavyToast("Sauvegarde importée", live?.snapshot ?? before, true);
  });
}

/** « 12 openings ajoutés, 3 déplacés »: what the merge did to the openings. */
function mergeText({ added, moved, removed }: MergeResult): string {
  const changes: [number, string][] = [
    [added, "ajouté"],
    [moved, "déplacé"],
    [removed, "retiré"],
  ];
  const parts = changes
    .filter(([n]) => n > 0)
    .map(([n, word], i) => {
      const s = n > 1 ? "s" : "";
      // The noun once, after the first number.
      return i === 0 ? `${n} opening${s} ${word}${s}` : `${n} ${word}${s}`;
    });
  return parts.length > 0 ? parts.join(", ") : "Sauvegarde fusionnée";
}

/** Merges `backup` into what is there, with an 8 s undoable toast; nothing new in it: nothing to undo. */
export function mergeImported(backup: Backup): Promise<void> {
  return serial(async () => {
    const live = livePending();
    const current = await currentId();
    const { before, result } = await mergeWithBackup(backup);
    if (!result.changed && !live) {
      ui().showToast("Rien de nouveau", false);
      return;
    }
    // A replay goes on, unless its opening or the one waiting behind it is no longer where it was.
    const replayed = ui().replay?.themeId;
    if ((replayed && !(await db.placements.get(replayed))) || (await currentId()) !== current) forgetGameUi();
    const text = result.changed ? mergeText(result) : "Rien de nouveau";
    heavyToast(text, live?.snapshot ?? before, true);
  });
}
