import { useCallback, useRef } from "react";
import type { Theme } from "../catalog/types";
import type { Tier, TierDef } from "../domain/tiers";
import { rankListed, redoWithFeedback, toggleReview, undoLast, undoWithFeedback } from "../game/commands";
import { PlayerCard, type PlayerControls } from "../game/PlayerCard";
import { useShortcuts } from "../game/useShortcuts";
import type { Settings } from "../settings/settings";
import { useUi } from "../state/ui";

type Props = {
  theme: Theme;
  tiers: readonly TierDef[];
  /** The tier it sits in, null when it is not ranked. */
  tier: Tier | null;
  settings: Settings;
  onClose: () => void;
  /** « Ouvrir dans la partie ». */
  onGame: () => void;
};

/** An opening played in its row of the Liste: the game's player, with its keys, and the tiers to rank it in. */
export function ListPlayer({ theme, tiers, tier, settings, onClose, onGame }: Props) {
  const controls = useRef<PlayerControls>(null);
  const rank = useCallback(
    (to: Tier) => {
      rankListed(theme.id, to).catch(console.error);
    },
    [theme.id],
  );
  useShortcuts(
    {
      onRank: rank,
      onToggle: () => controls.current?.toggle(),
      onMode: () => controls.current?.switchMode(),
      onIntro: () => controls.current?.selectIntro(),
      onSkip: () => {},
      onUndo: () => undoWithFeedback(undoLast),
      onRedo: redoWithFeedback,
      // Escape closes the notes first.
      onBack: () => {
        const ui = useUi.getState();
        if (ui.ratingOpen) ui.setRatingOpen(false);
        else if (!document.querySelector("dialog[open]")) onClose();
      },
      onRate: () => useUi.getState().setRatingOpen(!useUi.getState().ratingOpen),
      onMute: () => controls.current?.toggleMute(),
      onJump: (side) => controls.current?.jump(side),
      // ↑ and ↓ stay the page's: the list scrolls.
      onVolume: () => false,
      onFlag: () => void toggleReview(theme.id).catch(console.error),
    },
    tiers,
  );
  return (
    <PlayerCard
      theme={theme}
      controls={controls}
      clipLen={settings.clipLen}
      startMode={settings.startMode}
      sound={settings.sound}
      tiers={tiers}
      onRank={rank}
      onSkip={onClose}
      listed={{ tier, onClose, onGame }}
    />
  );
}
