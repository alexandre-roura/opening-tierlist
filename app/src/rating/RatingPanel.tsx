import type { RefObject } from "react";
import { createPortal } from "react-dom";
import type { Tier, TierDef } from "../domain/tiers";
import { PHONE, useMediaQuery } from "../ui/media";
import { RatingCard } from "./RatingCard";
import { RatingFullscreen } from "./RatingFullscreen";
import { RatingSheet } from "./RatingSheet";
import { type Rating, useRating } from "./useRating";

type Props = {
  id: string;
  themeId: string;
  /** Sorted best first: the suggestion is spread over them. */
  tiers: readonly TierDef[];
  onClose: () => void;
  /** « Classer en X » when the opening is not the one the game has on screen (the Liste, the menu of a tile). */
  onRank?: (tier: Tier) => void;
  /** The name of the opening, when no player shows it. */
  title?: string;
  /** « Noter », on the card or in the fullscreen controls. */
  opener: RefObject<HTMLElement | null>;
  /** Rendered inside the fullscreen element, over the video. */
  fullscreen?: boolean;
  /** Closed, playing its way out; `onGone` once it is over. */
  leaving: boolean;
  onGone: () => void;
};

export type LayoutProps = Pick<Props, "id" | "title" | "onClose" | "opener" | "leaving" | "onGone"> & {
  rating: Rating;
};

/**
 * « Noter »: the five criteria rated 1 to 5 on a radar. The average and the tier it points to stay hidden until the
 * five are rated (or « Afficher la note »). It never ranks on its own: only « Classer en X » does.
 */
export function RatingPanel({ themeId, tiers, onRank, fullscreen = false, ...shared }: Props) {
  const rating = useRating(themeId, tiers, shared.onClose, onRank);
  const phone = useMediaQuery(PHONE);
  if (fullscreen) return <RatingFullscreen {...shared} rating={rating} />;
  // Out of the player card, whose frame floats, fades while dragged and would hold a fixed child.
  return createPortal(
    phone ? <RatingSheet {...shared} rating={rating} /> : <RatingCard {...shared} rating={rating} />,
    document.body,
  );
}
