import type { Theme } from "../catalog/types";
import type { Tier, TierDef } from "../domain/tiers";

/** Openings classés qu'il faut à une décennie, une franchise ou un artiste pour que sa moyenne dise quelque chose. */
export const MIN_GROUP = 3;
/** Sous ce nombre d'openings classés, un rang de popularité ne se compare à rien. */
export const MIN_COMPARED = 10;
/** Écart minimal (en part des openings classés) pour parler d'un avis à contre-courant. */
const MIN_GAP = 0.25;
const GAPS_PER_SIDE = 5;

export type Group = {
  key: string;
  name: string;
  count: number;
  /** Position moyenne sur l'échelle des tiers : 0 = premier tier, 1 = dernier. */
  at: number;
  /** Le tier le plus proche de cette moyenne. */
  tier: TierDef;
  /** Son opening le mieux classé. */
  best: Theme;
};
/** `rank` : rang de popularité parmi les openings classés (1 = le plus populaire). */
export type Gap = { theme: Theme; tier: TierDef; rank: number };
export type Stats = {
  total: number;
  distribution: { tier: TierDef; count: number }[];
  decades: Group[];
  franchises: Group[];
  artists: Group[];
  /** Openings classés et présents au catalogue : la base des rangs de popularité. */
  compared: number;
  above: Gap[];
  below: Gap[];
};

type Ranked = { theme: Theme; pos: number };
type Input = {
  /** Dans l'ordre du tableau. */
  tiers: readonly TierDef[];
  /** Dans l'ordre du tableau (usePlacements). */
  placements: readonly { themeId: string; tier: Tier }[];
  themes: readonly Theme[];
};

export function computeStats({ tiers, placements, themes }: Input): Stats {
  const position = new Map(tiers.map((t, i) => [t.id, i]));
  const byId = new Map(themes.map((t) => [t.id, t]));
  const counts = tiers.map(() => 0);
  const ranked: Ranked[] = [];
  for (const p of placements) {
    const pos = position.get(p.tier);
    if (pos === undefined) continue;
    counts[pos] = (counts[pos] ?? 0) + 1;
    const theme = byId.get(p.themeId);
    if (theme) ranked.push({ theme, pos });
  }
  ranked.sort((a, b) => a.pos - b.pos);

  const titles = new Map<string, string[]>();
  for (const { anime } of themes) {
    const list = titles.get(anime.franchise) ?? [];
    list.push(anime.titleFr ?? anime.title);
    titles.set(anime.franchise, list);
  }
  const decade = (t: Theme) => Math.floor(t.year / 10) * 10;

  return {
    total: counts.reduce((a, b) => a + b, 0),
    distribution: tiers.map((tier, i) => ({ tier, count: counts[i] ?? 0 })),
    decades: groups(
      ranked,
      tiers,
      (t) => [String(decade(t))],
      (key) => `Années ${key}`,
    ).sort((a, b) => Number(a.key) - Number(b.key)),
    franchises: groups(
      ranked,
      tiers,
      (t) => [t.anime.franchise],
      (key) => franchiseName(titles.get(key) ?? [key]),
    ),
    artists: groups(
      ranked,
      tiers,
      (t) => [...new Set(t.song.artists)],
      (key) => key,
    ),
    compared: ranked.length,
    ...gaps(ranked, tiers),
  };
}

const oneTier = (ranked: Ranked[]) => new Set(ranked.map((r) => r.pos)).size < 2;

/** Les groupes d'au moins MIN_GROUP openings, du mieux classé au moins bien classé. Un groupe seul ne compare rien. */
function groups(
  ranked: Ranked[],
  tiers: readonly TierDef[],
  keysOf: (t: Theme) => string[],
  nameOf: (key: string) => string,
): Group[] {
  if (oneTier(ranked)) return [];
  const members = new Map<string, Ranked[]>();
  for (const r of ranked)
    for (const key of keysOf(r.theme)) {
      const list = members.get(key) ?? [];
      list.push(r);
      members.set(key, list);
    }
  const out: Group[] = [];
  for (const [key, list] of members) {
    const mean = list.reduce((sum, r) => sum + r.pos, 0) / list.length;
    // À égale distance de deux tiers, le meilleur.
    const tier = tiers[Math.ceil(mean - 0.5)];
    const best = list[0]?.theme;
    if (list.length < MIN_GROUP || !tier || !best) continue;
    out.push({ key, name: nameOf(key), count: list.length, at: mean / (tiers.length - 1), tier, best });
  }
  if (out.length < 2) return [];
  return out.sort((a, b) => a.at - b.at || b.count - a.count || a.name.localeCompare(b.name, "fr"));
}

/** Part des autres valeurs battues par chacune (0 à 1), une égalité comptant pour moitié. */
function shares(values: number[]): number[] {
  return values.map((v) => {
    const beaten = values.filter((o) => o < v).length;
    const ties = values.filter((o) => o === v).length - 1;
    return (beaten + ties / 2) / (values.length - 1);
  });
}

/**
 * Les openings que les joueurs placent bien plus haut (ou plus bas) que leur popularité. Les deux se comparent en
 * rang parmi les openings classés : ni le nombre de tiers ni une tier list généreuse ne faussent l'écart.
 */
function gaps(ranked: Ranked[], tiers: readonly TierDef[]): { above: Gap[]; below: Gap[] } {
  if (ranked.length < MIN_COMPARED || oneTier(ranked)) return { above: [], below: [] };
  const scores = ranked.map((r) => r.theme.popularity.score);
  const popular = shares(scores);
  const liked = shares(ranked.map((r) => -r.pos));
  const all = ranked.flatMap(({ theme, pos }, i) => {
    const tier = tiers[pos];
    const rank = scores.filter((s) => s > theme.popularity.score).length + 1;
    return tier ? [{ gap: (liked[i] ?? 0) - (popular[i] ?? 0), entry: { theme, tier, rank } }] : [];
  });
  const side = (sign: 1 | -1) =>
    all
      .filter((g) => g.gap * sign >= MIN_GAP)
      .sort((a, b) => (b.gap - a.gap) * sign)
      .slice(0, GAPS_PER_SIDE)
      .map((g) => g.entry);
  return { above: side(1), below: side(-1) };
}

const WORD = /[\p{L}\p{N}]/u;

/**
 * Le catalogue ne nomme que les saisons : le nom d'une franchise est ce que leurs titres ont en commun
 * (« Mushoku Tensei: … » et « Mushoku Tensei II: … » → « Mushoku Tensei »), sinon le titre le plus court.
 */
export function franchiseName(titles: readonly string[]): string {
  const all = titles.map((t) => t.replace(/ \(TV\)/g, ""));
  const shortest = all.reduce((a, b) => (b.length < a.length ? b : a), all[0] ?? "");
  let end = 0;
  while (end < shortest.length && all.every((t) => t[end] === shortest[end])) end++;
  // Jamais au milieu d'un mot.
  const splits = (n: number) => WORD.test(shortest[n - 1] ?? "") && all.some((t) => WORD.test(t[n] ?? ""));
  while (end > 0 && splits(end)) end--;
  let name = shortest.slice(0, end);
  if (!all.includes(name)) name = (name.split(": ")[0] ?? "").replace(/[^\p{L}\p{N}!?)]+$/u, "");
  return name.length >= 3 ? name : shortest;
}
