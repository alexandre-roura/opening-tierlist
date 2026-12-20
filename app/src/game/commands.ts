import {
  deleteTier,
  ensureCurrent,
  getCatalog,
  keep,
  move,
  playNow,
  rank,
  redo,
  reviewable,
  skip,
  toggleFlag,
  undo,
  unrank,
} from "../db/actions";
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
import { markEvening } from "./useEvening";

// One path for drag-and-drop, tier-letter clicks and keyboard shortcuts: same db action, same toast,
// same undo. Commands run one after another so a burst of keys never ranks the same theme twice.
let chain: Promise<unknown> = Promise.resolve();

export function serial<T>(fn: () => Promise<T>): Promise<T> {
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
    if (ui().replay?.themeId === themeId) return settleReplayed(themeId, tier, index);
    const song = await songOf(themeId);
    const label = await labelOf(tier);
    if (!(await move(themeId, tier, index))) return false;
    ui().markFresh(themeId);
    ui().showToast(`« ${song} » déplacé en ${label}`);
    return true;
  });
}

/**
 * The decision on the opening being replayed: moved (`index` omitted = end of the tier), or kept where it is when
 * it was marked « à revoir » and its own tier is chosen. Either way the mark goes, unless it was put during this
 * very replay, and a review goes on to the next opening.
 */
async function settleReplayed(id: string, tier: Tier, index?: number): Promise<boolean> {
  const placed = await db.placements.get(id);
  if (!placed) return false;
  const reviewing = ui().review !== null;
  const marked = ui().markedHere !== id && (await db.flags.get(id)) !== undefined;
  const song = await songOf(id);
  const label = await labelOf(tier);
  const inTier = await db.placements.where("tier").equals(tier).sortBy("order");
  const own = inTier.findIndex((p) => p.themeId === id);
  const end = inTier.length - (own === -1 ? 0 : 1);
  // Its own place: the one it was dropped on, or the tier's end; chosen for a marked opening, its tier is enough.
  const stays = own !== -1 && (own === (index ?? end) || (index === undefined && (marked || reviewing)));
  if (stays) {
    const kept = marked && (await keep(id));
    if (kept) ui().showToast(`« ${song} » gardé en ${label}`);
    if (reviewing) await nextReview(id);
    return kept;
  }
  if (!(await move(id, tier, index ?? end, marked))) return false;
  ui().markFresh(id);
  ui().showToast(`« ${song} » déplacé en ${label}`);
  if (reviewing) await nextReview(id);
  return true;
}

/** Replays the next opening to review, or goes back to the game after the last; `id` is the one just done. */
async function nextReview(id: string): Promise<void> {
  const [next, ...rest] = await reviewable(ui().review ?? []);
  const { replay, review } = ui();
  // Left meanwhile (Échap, another tile).
  if (!review || replay?.themeId !== id) return;
  if (next === undefined) ui().endReplay();
  else ui().startReplay(next, replay.resume, rest);
}

/** « Passer » during a review: on to the next opening, this one keeps its mark. */
export function skipReviewed(expectedId: string): Promise<void> {
  return serial(() => nextReview(expectedId));
}

/** « Garder »: confirms the replayed opening in its tier. */
export function keepReplayed(expectedId: string): Promise<boolean> {
  return serial(async () => {
    const placed = await db.placements.get(expectedId);
    if (!placed || ui().replay?.themeId !== expectedId) return false;
    return settleReplayed(expectedId, placed.tier);
  });
}

/** Marks the opening on screen « à revoir », or takes the mark off. */
export function toggleReview(themeId: string): Promise<void> {
  return serial(async () => {
    const on = await toggleFlag(themeId);
    useUi.setState({ markedHere: on && ui().replay?.themeId === themeId ? themeId : null });
    ui().showToast(`« ${await songOf(themeId)} » ${on ? "à revoir" : "n'est plus à revoir"}`, false);
  });
}

/**
 * Moves the opening being replayed (see `settleReplayed`). A replay never ranks nor skips the current
 * opening. With `expectedId`, a no-op (no toast) unless that theme is still the one replayed; and once its
 * placement is gone (Annuler), nothing moves.
 */
export function moveReplayed(tier: Tier, index?: number, expectedId?: string): Promise<boolean> {
  return serial(async () => {
    const id = ui().replay?.themeId;
    if (!id || (expectedId !== undefined && id !== expectedId)) return false;
    return settleReplayed(id, tier, index);
  });
}

/** « Retirer du classement », with an undoable toast; a review goes on to the next opening. */
export function removeRanked(themeId: string): Promise<boolean> {
  return serial(async () => {
    const song = await songOf(themeId);
    if (!(await unrank(themeId))) return false;
    ui().showToast(`« ${song} » retiré du classement`);
    if (ui().review !== null) await nextReview(themeId);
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

/**
 * Plays an unranked opening now (from the Liste). Resolves to whether it is the current one: no toast when it
 * already was, false when it cannot be (ranked meanwhile, out of the catalogue).
 */
export function startNow(themeId: string): Promise<boolean> {
  return serial(async () => {
    // The Liste may be the first page opened: the queue does not exist yet.
    await ensureCurrent();
    const result = await playNow(themeId);
    // Chosen in the Liste: the game opens on it, not on the resume screen.
    if (result !== "refused") markEvening();
    if (result === "started") ui().showToast(`« ${await songOf(themeId)} » en cours`);
    return result !== "refused";
  });
}

/**
 * Ranks the opening played in the Liste at the end of `tier`, or moves it there; its own tier changes nothing. The
 * game keeps its current opening, unless it is that one.
 */
export function rankListed(themeId: string, tier: Tier): Promise<boolean> {
  return serial(async () => {
    await ensureCurrent();
    const song = await songOf(themeId);
    const label = await labelOf(tier);
    const placed = await db.placements.get(themeId);
    if (placed?.tier === tier) return false;
    if (placed) await move(themeId, tier, await db.placements.where("tier").equals(tier).count());
    else await rank(themeId, tier, undefined, true);
    ui().showToast(`« ${song} » ${placed ? "déplacé en" : "en"} ${label}`);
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
    if (!undone) return;
    ui().showRedoToast("Annulé");
    // During a review, the opening whose mark came back is the one to decide again; the one on screen follows.
    const { replay, review } = ui();
    if (!replay || !review || undone.kind !== "move" || !undone.flag) return;
    const back = undone.themeId;
    if (back !== replay.themeId)
      ui().startReplay(back, replay.resume, [replay.themeId, ...review.filter((id) => id !== back)]);
  });
}

export function redoLast(): Promise<void> {
  return serial(async () => {
    const redone = await redo();
    if (!redone) return;
    if (redone.kind === "rank" || redone.kind === "move") ui().markFresh(redone.themeId);
    ui().showToast("Rétabli");
    // During a review, the decision made again also moves on.
    if (redone.kind === "move" && redone.flag) await nextReview(redone.themeId);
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
