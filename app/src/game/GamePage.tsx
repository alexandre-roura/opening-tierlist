import { useEffect, useRef, useState } from "react";
import { ensureCurrent, getCatalog } from "../db/actions";
import { usePlacements, useQueueState } from "../db/hooks";
import { rankCurrent, skipCurrent, undoLast } from "./commands";
import { DndBoard } from "./DndBoard";
import styles from "./GamePage.module.css";
import type { PlayerControls } from "./PlayerCard";
import { UndoToast } from "./UndoToast";
import { useShortcuts } from "./useShortcuts";

/** The game screen: the opening being played, then the tier list. Every action targets the opening on screen. */
export function GamePage() {
  const [ready, setReady] = useState(false);
  const queue = useQueueState();
  const placements = usePlacements();
  const controls = useRef<PlayerControls>(null);

  useEffect(() => {
    let alive = true;
    ensureCurrent()
      .then(() => {
        if (alive) setReady(true);
      })
      .catch(console.error);
    return () => {
      alive = false;
    };
  }, []);

  const { byId } = getCatalog();
  const currentId = queue?.current ?? null;
  const current = currentId ? (byId.get(currentId) ?? null) : null;

  const skip = () => {
    if (current) skipCurrent(current.id).catch(console.error);
  };

  useShortcuts({
    onRank: (tier) => {
      if (current) rankCurrent(tier, undefined, current.id).catch(console.error);
    },
    onToggle: () => controls.current?.toggle(),
    onMode: () => controls.current?.switchMode(),
    onSkip: skip,
    onUndo: () => {
      undoLast().catch(console.error);
    },
  });

  if (!ready || queue === undefined || placements === undefined) return null;

  return (
    <main>
      <DndBoard
        current={current}
        placements={placements}
        byId={byId}
        onSkip={skip}
        controls={controls}
        empty={<p className={styles.empty}>Tout est classé pour l'instant</p>}
        heading={<h2 className={styles.heading}>Tier list</h2>}
      />
      <UndoToast />
    </main>
  );
}
