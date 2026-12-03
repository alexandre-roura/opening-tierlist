import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AddTierButton, EditTiersButton, TierEditor } from "../board/TierEditor";
import { ensureCurrent, getCatalog } from "../db/actions";
import { db } from "../db/db";
import { usePlacements, useQueueState, useTiers } from "../db/hooks";
import { useUi } from "../state/ui";
import { moveReplayed, rankCurrent, skipCurrent, undoLast } from "./commands";
import { DndBoard } from "./DndBoard";
import styles from "./GamePage.module.css";
import type { PlayerControls, ReplayInfo } from "./PlayerCard";
import { UndoToast } from "./UndoToast";
import { useShortcuts } from "./useShortcuts";

/**
 * The game screen: the opening being played, then the tier list. Every action targets the opening on screen: the
 * current one, or a ranked one being replayed (then ranking keys move it, and nothing is ranked nor skipped).
 */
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
  const replayState = useUi((s) => s.replay);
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

  // The replayed opening, its tile and its tier, read live: the banner follows a move, a rename or a recolour.
  const replayId = replayState?.themeId ?? null;
  const replayTheme = replayId ? byId.get(replayId) : undefined;
  const replayPlacement = replayId ? placements?.find((p) => p.themeId === replayId) : undefined;
  const replayTier = replayPlacement && tiers?.find((t) => t.id === replayPlacement.tier);
  // Two live queries (tiers, placements) may land one render apart: keep the last tier seen meanwhile.
  const lastInfo = useRef<ReplayInfo | null>(null);
  if (replayTier) lastInfo.current = { label: replayTier.label, color: replayTier.color };
  // Until the replay ends, the card keeps the replayed opening (even once its tile is gone): no other one loads.
  const info = replayId ? lastInfo.current : null;
  const replay = replayTheme && info ? { theme: replayTheme, info } : null;

  // The replayed tile is gone (Annuler took its placement back): the replay ends. Undoing its rank makes it the
  // current opening again: it then keeps playing as is, and the opening that was waiting is not resumed.
  const gone = replayId !== null && placements !== undefined && (!replayTheme || !replayPlacement);
  useLayoutEffect(() => {
    if (!gone || !replayId) return;
    let alive = true;
    db.meta
      .get("queue")
      .then((q) => {
        if (!alive || useUi.getState().replay?.themeId !== replayId) return;
        useUi.getState().endReplay({ restore: q?.value.current !== replayId });
      })
      .catch(console.error);
    return () => {
      alive = false;
    };
  }, [gone, replayId]);
  // Leaving the page ends a replay, without a resume left over for the next visit.
  useEffect(
    () => () => {
      useUi.getState().endReplay();
      useUi.setState({ returning: null });
    },
    [],
  );

  const skip = () => {
    if (current) skipCurrent(current.id).catch(console.error);
  };
  const back = () => useUi.getState().endReplay();
  const startReplay = (themeId: string) => {
    const ui = useUi.getState();
    if (ui.editingTiers || !byId.has(themeId) || !placements?.some((p) => p.themeId === themeId)) return;
    ui.startReplay(themeId, {
      mode: ui.mode,
      time: controls.current?.position() ?? 0,
      themeId: current?.id ?? null,
      positions: ui.positions,
      playing: ui.playing,
    });
  };

  useShortcuts(
    {
      onRank: (tier) => {
        const replaying = useUi.getState().replay?.themeId;
        if (replaying) moveReplayed(tier, undefined, replaying).catch(console.error);
        else if (current) rankCurrent(tier, undefined, current.id).catch(console.error);
      },
      onToggle: () => controls.current?.toggle(),
      onMode: () => controls.current?.switchMode(),
      onIntro: () => controls.current?.selectIntro(),
      onSkip: () => (useUi.getState().replay ? back() : skip()),
      onUndo: () => {
        undoLast().catch(console.error);
      },
      onReplay: startReplay,
      onBack: back,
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
        replay={replay}
        onReplay={startReplay}
        onBack={back}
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
