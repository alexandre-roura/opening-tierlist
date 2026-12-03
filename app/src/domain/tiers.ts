export const TIERS = ["S", "A", "B", "C", "D"] as const;
export type Tier = (typeof TIERS)[number];

export function tierFromKey(key: string): Tier | null {
  if (/^[1-5]$/.test(key)) return TIERS[Number(key) - 1] ?? null;
  const upper = key.toUpperCase();
  return (TIERS as readonly string[]).includes(upper) ? (upper as Tier) : null;
}
