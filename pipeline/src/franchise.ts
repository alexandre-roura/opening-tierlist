import type { AnimeInfo } from "./model.ts";

const LINKED = new Set(["PREQUEL", "SEQUEL", "PARENT", "SIDE_STORY"]);

export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Strips season markers so "Attack on Titan Season 2" and "Attack on Titan" share a slug. */
function baseTitle(title: string): string {
  return title
    .replace(/[:\-–]\s.*$/, "")
    .replace(/\s+(season|part|cour)\s*\d+.*$/i, "")
    .replace(/\s+\d+(st|nd|rd|th)\s+season.*$/i, "")
    .trim();
}

/**
 * Regroupe les animes en franchises : composantes connexes des relations AniList
 * (préquelle, suite, parent, histoire parallèle) entre les animes connus.
 * Renvoie anilistId → slug de franchise (titre de l'anime le plus populaire du groupe).
 * `overrides` force le slug d'un groupe dès qu'un de ses animes y figure.
 */
export function groupFranchises(
  animes: AnimeInfo[],
  overrides: Record<number, string> = {},
): Map<number, string> {
  const parent = new Map<number, number>();
  const find = (x: number): number => {
    let root = x;
    while (parent.get(root) !== root) root = parent.get(root) as number;
    let cur = x;
    while (cur !== root) {
      const next = parent.get(cur) as number;
      parent.set(cur, root);
      cur = next;
    }
    return root;
  };
  for (const a of animes) parent.set(a.anilistId, a.anilistId);
  for (const a of animes) {
    for (const r of a.relations) {
      if (!LINKED.has(r.type) || !parent.has(r.anilistId)) continue;
      const ra = find(a.anilistId);
      const rb = find(r.anilistId);
      if (ra !== rb) parent.set(ra, rb);
    }
  }
  const groups = new Map<number, AnimeInfo[]>();
  for (const a of animes) {
    const root = find(a.anilistId);
    const list = groups.get(root) ?? [];
    list.push(a);
    groups.set(root, list);
  }
  const result = new Map<number, string>();
  for (const members of groups.values()) {
    const forced = members.map((m) => overrides[m.anilistId]).find((s) => s !== undefined);
    const top = [...members].sort((x, y) => y.popularity - x.popularity || x.anilistId - y.anilistId)[0];
    const slug = forced ?? slugify(baseTitle(top?.titleEnglish ?? top?.titleRomaji ?? "")) ?? "";
    for (const m of members) result.set(m.anilistId, slug || `anilist-${m.anilistId}`);
  }
  return result;
}

/** Animes reliés (suite, préquelle, parent, histoire parallèle) absents de `animes` : les saisons à aller chercher. */
export function missingRelatives(animes: AnimeInfo[]): number[] {
  const known = new Set(animes.map((a) => a.anilistId));
  const out = new Set<number>();
  for (const a of animes)
    for (const r of a.relations) if (LINKED.has(r.type) && !known.has(r.anilistId)) out.add(r.anilistId);
  return [...out];
}
