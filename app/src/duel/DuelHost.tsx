import { type RefObject, useEffect } from "react";
import type { Theme } from "../catalog/types";
import type { Placement } from "../db/db";
import type { TierDef } from "../domain/tiers";
import type { PlayerControls } from "../game/PlayerCard";
import type { Mode } from "../player/clip";
import { useUi } from "../state/ui";
import { DuelView } from "./DuelView";

type Props = {
  tiers: readonly TierDef[];
  placements: readonly Placement[];
  byId: Map<string, Theme>;
  clipLen: number;
  startMode: Mode;
  controls: RefObject<PlayerControls | null>;
};

const close = () => useUi.setState({ duel: null });

/** The duels of the tier picked in the menu, over the game; the game's player waits, paused where it was. */
export function DuelHost({ tiers, placements, byId, clipLen, startMode, controls }: Props) {
  const id = useUi((s) => s.duel);
  const tier = tiers.find((t) => t.id === id);
  const on = tier !== undefined;

  // Its tier is gone (deleted in another tab): so are its duels.
  useEffect(() => {
    if (id !== null && !on) close();
  }, [id, on]);
  useEffect(() => close, []);

  useEffect(() => {
    if (!on) return;
    let resume = useUi.getState().playing;
    if (resume) controls.current?.toggle();
    // A fallback source that answers meanwhile starts the game's player again: not now.
    const stop = useUi.subscribe((s, before) => {
      if (!s.playing || before.playing) return;
      resume = true;
      controls.current?.toggle();
    });
    return () => {
      stop();
      if (resume && !useUi.getState().playing) controls.current?.toggle();
    };
  }, [on, controls]);

  if (!tier) return null;
  return (
    <DuelView
      key={tier.id}
      tier={tier}
      placements={placements}
      byId={byId}
      clipLen={clipLen}
      startMode={startMode}
      volume={controls.current?.volume() ?? 1}
      onClose={close}
    />
  );
}
