import { useFlags } from "../db/hooks";
import { toggleReview } from "./commands";

/** The « à revoir » flag, on the player and in the Liste. */
export const FLAG_ICON = "M6 21V4h13l-3.5 4.5L19 13H6";

/** Marks the opening on screen « à revoir » (V), over the video. Marked, the flag is filled. */
export function FlagButton({ themeId, className }: { themeId: string; className?: string }) {
  const flagged = useFlags()?.has(themeId) ?? false;
  return (
    <button
      type="button"
      className={className}
      aria-label="À revoir"
      aria-pressed={flagged}
      aria-keyshortcuts="V"
      // Its gestures stay off the screen below (pause, double-click, taps).
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        toggleReview(themeId).catch(console.error);
      }}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={FLAG_ICON} />
      </svg>
    </button>
  );
}
