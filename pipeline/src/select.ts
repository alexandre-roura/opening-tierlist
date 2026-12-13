import type { Candidate } from "./model.ts";

export type SelectOptions = {
  size: number;
  /** Part visée d'openings d'animes vus par au moins un joueur (0 à 1). */
  seenShare: number;
  force: string[];
  exclude: string[];
  /** Plafond fixé à la main par franchise ; sinon `defaultCap`. */
  caps: Record<string, number>;
};

export function defaultCap(opCount: number): number {
  return Math.max(1, Math.round(1.2 * Math.sqrt(opCount)));
}

export type Selection = { picked: Candidate[]; capped: Map<string, { kept: number; total: number }> };

/**
 * Choisit les openings de la vague :
 * 1. `exclude` (id ou franchise) retire ; `force` prend toujours, hors plafond et hors taille ;
 * 2. plafond par franchise (les meilleurs scores restent) ;
 * 3. mélange vu / non vu selon `seenShare`, chaque moitié par score décroissant, l'autre complète si besoin.
 */
export function selectThemes(candidates: Candidate[], opts: SelectOptions): Selection {
  const excluded = new Set(opts.exclude);
  const forced = new Set(opts.force);
  const pool = candidates.filter(
    (c) => forced.has(c.theme.id) || (!excluded.has(c.theme.id) && !excluded.has(c.franchise)),
  );
  const byScore = [...pool].sort((a, b) => b.score - a.score || a.theme.id.localeCompare(b.theme.id));

  const totals = new Map<string, number>();
  for (const c of pool) totals.set(c.franchise, (totals.get(c.franchise) ?? 0) + 1);
  const capOf = (f: string) => opts.caps[f] ?? defaultCap(totals.get(f) ?? 0);

  const picked: Candidate[] = byScore.filter((c) => forced.has(c.theme.id));
  const pickedIds = new Set(picked.map((c) => c.theme.id));
  // Les openings forcés comptent dans le plafond de leur franchise, mais passent même s'il est atteint.
  const kept = new Map<string, number>();
  for (const c of picked) kept.set(c.franchise, (kept.get(c.franchise) ?? 0) + 1);

  const eligible = byScore.filter((c) => !pickedIds.has(c.theme.id));
  const take = (list: Candidate[], quota: number) => {
    let n = 0;
    for (const c of list) {
      if (picked.length >= opts.size || n >= quota) break;
      if (pickedIds.has(c.theme.id)) continue;
      if ((kept.get(c.franchise) ?? 0) >= capOf(c.franchise)) continue;
      picked.push(c);
      pickedIds.add(c.theme.id);
      kept.set(c.franchise, (kept.get(c.franchise) ?? 0) + 1);
      n++;
    }
  };

  const remaining = Math.max(0, opts.size - picked.length);
  const forcedSeen = picked.filter((c) => c.seenBy.length > 0).length;
  const seenQuota = Math.max(0, Math.round(opts.size * opts.seenShare) - forcedSeen);
  const seen = eligible.filter((c) => c.seenBy.length > 0);
  const unseen = eligible.filter((c) => c.seenBy.length === 0);
  take(seen, Math.min(seenQuota, remaining));
  take(unseen, opts.size - picked.length);
  take(seen, opts.size - picked.length);

  const capped = new Map<string, { kept: number; total: number }>();
  for (const [f, total] of totals) {
    const k = picked.filter((c) => c.franchise === f).length;
    if (total > capOf(f) && k < total) capped.set(f, { kept: k, total });
  }
  return { picked, capped };
}

/**
 * Élargit une présélection à tous les openings des franchises qu'elle touche : on compare ainsi tous les OP
 * d'une franchise (toutes saisons) avec leurs vues YouTube, pas seulement ceux que le pré-score a gardés.
 */
export function withWholeFranchises(shortlist: Candidate[], all: Candidate[]): Candidate[] {
  const franchises = new Set(shortlist.map((c) => c.franchise));
  const ids = new Set(shortlist.map((c) => c.theme.id));
  return [...shortlist, ...all.filter((c) => franchises.has(c.franchise) && !ids.has(c.theme.id))];
}

/** Copie doublée ou traduite d'un opening (`OnePiece-OP1-EN`, `-EN4Kids`, `KamiNoTou-OP1-KO`) : même chanson ou presque. */
export function isLocalizedVariant(id: string): boolean {
  return /-OP\d+[a-z]?(?:v\d+)?-(?:EN|KO|ES|FR|DE|IT|PT|ZH|CN|RU)\w*$/i.test(id);
}

/**
 * Dans chaque franchise, les openings les plus vus sur YouTube passent devant : on redistribue les scores de la
 * franchise (la place de la franchise ne change pas) dans l'ordre des vues, ceux sans vues à la fin.
 */
export function orderFranchiseByViews(pool: Candidate[]): void {
  const groups = new Map<string, Candidate[]>();
  for (const c of pool) groups.set(c.franchise, [...(groups.get(c.franchise) ?? []), c]);
  for (const list of groups.values()) {
    const scores = list.map((c) => c.score).sort((a, b) => b - a);
    const byViews = [...list].sort(
      (a, b) => (b.raw.youtubeViews ?? -1) - (a.raw.youtubeViews ?? -1) || b.score - a.score,
    );
    byViews.forEach((c, i) => {
      c.score = scores[i] as number;
    });
  }
}
