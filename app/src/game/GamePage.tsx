import { useEffect, useRef, useState } from "react";
import { AddTierButton, EditTiersButton, TierEditor } from "../board/TierEditor";
import { ensureCurrent, getCatalog } from "../db/actions";
import { usePlacements, useQueueState, useTiers } from "../db/hooks";
import { useUi } from "../state/ui";
import { rankCurrent, skipCurrent, undoLast } from "./commands";
import { DndBoard } from "./DndBoard";
import styles from "./GamePage.module.css";
import type { PlayerControls } from "./PlayerCard";
import { UndoToast } from "./UndoToast";
import { useShortcuts } from "./useShortcuts";

/** The game screen: the opening being played, then the tier list. Every action targets the opening on screen. */
export function GamePage() {
  // The id `ensureCurrent()` settled on: nothing is shown until the live queue agrees, so a stale opening
  // never flashes on screen (or the empty message before the first draw).
  const [ensured, setEnsured] = useState<{ id: string | null } | null>(null);
  const [synced, setSynced] = useState(false);
  const queue = useQueueState();
  const placements = usePlacements();
  const tiers = useTiers();
  const controls = useRef<PlayerControls>(null);
  const editing = useUi((s) => s.editingTiers);
  // The tier just added: its label field takes the focus once its row shows up.
  const [added, setAdded] = useState<string | null>(null);
  if (!editing && added !== null) setAdded(null);

  useEffect(() => {
    let alive = true;
    ensureCurrent()
      .then((id) => {
        if (alive) setEnsured({ id });
      })
      .catch(console.error);
    return () => {
      alive = false;
    };
  }, []);

  if (!synced && ensured && queue !== undefined && queue.current === ensured.id) setSynced(true);

  const { byId } = getCatalog();
  const currentId = queue?.current ?? null;
  const current = currentId ? (byId.get(currentId) ?? null) : null;

  const skip = () => {
    if (current) skipCurrent(current.id).catch(console.error);
  };

  useShortcuts(
    {
      onRank: (tier) => {
        if (current) rankCurrent(tier, undefined, current.id).catch(console.error);
      },
      onToggle: () => controls.current?.toggle(),
      onMode: () => controls.current?.switchMode(),
      onIntro: () => controls.current?.selectIntro(),
      onSkip: skip,
      onUndo: () => {
        undoLast().catch(console.error);
      },
    },
    tiers ?? [],
  );

  if (!synced || placements === undefined || tiers === undefined) return null;

  return (
    <main>
      <DndBoard
        tiers={tiers}
        current={current}
        placements={placements}
        byId={byId}
        onSkip={skip}
        controls={controls}
        empty={<p className={styles.empty}>Tout est classé pour l'instant</p>}
        heading={
          <div className={styles.headingRow}>
            <h2 className={styles.heading}>Tier list</h2>
            <EditTiersButton />
          </div>
        }
        tierEditor={(tier, index) => (
          <TierEditor tier={tier} index={index} count={tiers.length} autoFocus={tier.id === added} />
        )}
      />
      {editing && <AddTierButton tiers={tiers} onAdded={setAdded} />}
      <UndoToast />
    </main>
  );
}
