import { keyAt } from "./order";

export const TIER_COLORS = [
  "red",
  "orange",
  "yellow",
  "green",
  "blue",
  "violet",
  "pink",
  "teal",
  "lime",
  "grey",
] as const;
export type TierColor = (typeof TIER_COLORS)[number];

/** A tier's id: stable across renames. The default tiers use their letter as id. */
export type Tier = string;
export type TierDef = { id: Tier; label: string; color: TierColor; order: string };

export const MAX_TIERS = 10;
export const MAX_LABEL = 12;

/** Seed only (fresh install, v1 → v2 migration): everything else reads the tiers from the database. */
export const DEFAULT_TIERS: readonly TierDef[] = (() => {
  const keys: string[] = [];
  return (["S", "A", "B", "C", "D"] as const).map((letter, i) => {
    const order = keyAt(keys, keys.length);
    keys.push(order);
    return { id: letter, label: letter, color: TIER_COLORS[i] as TierColor, order };
  });
})();

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** What a reader counts as characters: an emoji (even a ZWJ family) or an accented letter is one. */
export function graphemeCount(text: string): number {
  let n = 0;
  for (const _ of graphemes.segment(text)) n++;
  return n;
}

/** Trimmed label, or null when empty or longer than MAX_LABEL graphemes. */
export function cleanLabel(label: string): string | null {
  const trimmed = label.trim();
  const n = graphemeCount(trimmed);
  return n >= 1 && n <= MAX_LABEL ? trimmed : null;
}

export function isTierColor(color: string): color is TierColor {
  return (TIER_COLORS as readonly string[]).includes(color);
}

/**
 * Keyboard shortcut → tier id. `1`–`9` pick the tier at that position (tiers sorted by order); a letter only
 * ranks when exactly one tier's label is that letter (case ignored). F, I, N and R belong to the player.
 */
export function tierFromKey(key: string, tiers: readonly TierDef[]): Tier | null {
  if (/^[1-9]$/.test(key)) return tiers[Number(key) - 1]?.id ?? null;
  if (key.length !== 1) return null;
  const lower = key.toLowerCase();
  if (lower === "f" || lower === "i" || lower === "n" || lower === "r") return null;
  const matches = tiers.filter((t) => t.label.toLowerCase() === lower);
  return matches.length === 1 ? (matches[0]?.id ?? null) : null;
}

/** The tier at `index`'s keys for aria-keyshortcuts (« 1 S »): only those tierFromKey maps back to it. */
export function tierShortcuts(tiers: readonly TierDef[], index: number): string | undefined {
  const tier = tiers[index];
  if (!tier) return undefined;
  const keys: string[] = [];
  if (index < 9 && tierFromKey(String(index + 1), tiers) === tier.id) keys.push(String(index + 1));
  const letter = tier.label.toUpperCase();
  if (/^\p{L}$/u.test(tier.label) && tierFromKey(tier.label, tiers) === tier.id) keys.push(letter);
  return keys.length > 0 ? keys.join(" ") : undefined;
}
