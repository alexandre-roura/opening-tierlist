import { applyDuel, type DuelSession, openDuel, saveDuel } from "../db/duels";
import type { DuelState } from "../domain/duel";
import type { TierDef } from "../domain/tiers";
import { serial } from "../game/commands";
import { useUi } from "../state/ui";

// In the game's chain: a choice is stored before the order is written, and no rank runs in between.

export const open = (tier: TierDef) => serial(() => openDuel(tier.id));

/** Stores the duels after a choice (or one taken back); `done` also writes the order in the tier. */
export function save(tier: TierDef, state: DuelState, session: DuelSession, done: boolean): Promise<void> {
  return serial(async () => {
    await saveDuel(tier.id, state);
    if (done) await applyDuel(tier.id, session);
  });
}

/** Leaving: the order known so far goes to the tier, with an undoable toast when it changed something. */
export function leave(tier: TierDef, session: DuelSession): Promise<void> {
  return serial(async () => {
    if (await applyDuel(tier.id, session)) useUi.getState().showToast(`Tier « ${tier.label} » ordonné`);
  });
}
