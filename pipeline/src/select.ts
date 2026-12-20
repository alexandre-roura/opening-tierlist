import type { Candidate } from "./model.ts";

export type SelectOptions = {
  size: number;
  /** Part visée d'openings d'animes vus par au moins un joueur (0 à 1). */
  seenShare: number;
  force: string[];
  exclude: string[];
  /** Plafond fixé à la main par franchise, en total cumulé sur toutes les vagues ; sinon `defaultCap` mis à l'échelle. */
  caps: Record<string, number>;
  /** Openings déjà publiés par franchise dans les vagues précédentes : ils comptent dans le plafond. */
  published?: Record<string, number>;
  /** Taille cumulée du catalogue après cette vague (vagues précédentes + celle-ci), pour l'échelle du plafond. */
  cumulativeSize?: number;
  /** Chansons déjà publiées (clés `songKey`) : une même chanson n'est jamais reprise dans sa franchise. */
  publishedSongs?: Set<string>;
  /** Nombre minimal d'openings retenus que chaque joueur connaît, forcés compris. */
  minSeenBy?: Record<string, number>;
  /** Vues YouTube exigées d'une saison que personne n'a vue dans une franchise vue (0 ou absent : pas de règle). */
  unseenSeasonMinViews?: number;
  /** Openings déjà dans la liste : avance de `INCUMBENT_BONUS`, pour que le bruit des vues ne les échange pas. */
  incumbents?: Set<string>;
};

export const INCUMBENT_BONUS = 0.03;

/** Saison que personne n'a vue, alors que sa franchise est vue. */
export function isUnseenSeason(c: Candidate): boolean {
  return c.seenBy.length > 0 && c.seasonSeenBy?.length === 0;
}

/** Clé d'une chanson dans sa franchise : même titre à la casse, aux accents et à la ponctuation près. */
export function songKey(franchise: string, songTitle: string): string {
  const norm = songTitle
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, "");
  return `${franchise}|${norm}`;
}

export function defaultCap(opCount: number): number {
  return Math.max(1, Math.round(1.2 * Math.sqrt(opCount)));
}

/** Taille de catalogue pour laquelle `defaultCap` est calibré (la vague 1). */
export const CAP_BASE_SIZE = 200;

/**
 * Plafond cumulé d'une franchise sur toutes les vagues : le plafond manuel tel quel, sinon
 * round(defaultCap(OP restants + publiés) × √(taille cumulée / 200)), l'échelle ne descendant jamais sous 1.
 */
export function franchiseCap(
  manual: number | undefined,
  remaining: number,
  published: number,
  cumulativeSize: number = CAP_BASE_SIZE,
): number {
  if (manual !== undefined) return manual;
  return Math.round(
    defaultCap(remaining + published) * Math.max(1, Math.sqrt(cumulativeSize / CAP_BASE_SIZE)),
  );
}

export type Selection = { picked: Candidate[]; capped: Map<string, { kept: number; total: number }> };

/**
 * Choisit les openings de la vague :
 * 1. `exclude` (id ou franchise) retire ; `force` prend toujours, hors plafond et hors taille ;
 *    une saison non vue d'une franchise vue n'entre qu'avec `unseenSeasonMinViews` vues ;
 * 2. plafond par franchise (les meilleurs scores restent) ;
 * 3. `minSeenBy` : les meilleurs openings connus de chaque joueur, jusqu'à son minimum ;
 * 4. mélange vu / non vu selon `seenShare`, chaque moitié par score décroissant, l'autre complète si besoin.
 */
export function selectThemes(candidates: Candidate[], opts: SelectOptions): Selection {
  const excluded = new Set(opts.exclude);
  const forced = new Set(opts.force);
  const minViews = opts.unseenSeasonMinViews ?? 0;
  const tooObscure = (c: Candidate) => isUnseenSeason(c) && (c.raw.youtubeViews ?? 0) < minViews;
  const pool = candidates.filter(
    (c) =>
      forced.has(c.theme.id) || (!excluded.has(c.theme.id) && !excluded.has(c.franchise) && !tooObscure(c)),
  );
  const rank = (c: Candidate) => c.score + (opts.incumbents?.has(c.theme.id) ? INCUMBENT_BONUS : 0);
  const byScore = [...pool].sort((a, b) => rank(b) - rank(a) || a.theme.id.localeCompare(b.theme.id));

  const totals = new Map<string, number>();
  for (const c of pool) totals.set(c.franchise, (totals.get(c.franchise) ?? 0) + 1);
  const pub = (f: string) => opts.published?.[f] ?? 0;
  /** Plafond cumulé (vagues précédentes comprises). */
  const cumCap = (f: string) => franchiseCap(opts.caps[f], totals.get(f) ?? 0, pub(f), opts.cumulativeSize);
  /** Places restantes pour cette vague. */
  const capOf = (f: string) => cumCap(f) - pub(f);

  const picked: Candidate[] = byScore.filter((c) => forced.has(c.theme.id));
  const pickedIds = new Set(picked.map((c) => c.theme.id));
  // Les openings forcés comptent dans le plafond de leur franchise, mais passent même s'il est atteint.
  const kept = new Map<string, number>();
  for (const c of picked) kept.set(c.franchise, (kept.get(c.franchise) ?? 0) + 1);
  // Une chanson (dans sa franchise) une seule fois : les versions d'un même OP (OP1 / OP1-TV, S1 / S2).
  const songs = new Set(opts.publishedSongs);
  for (const c of picked) songs.add(songKey(c.franchise, c.theme.songTitle));

  const eligible = byScore.filter((c) => !pickedIds.has(c.theme.id));
  const take = (list: Candidate[], quota: number) => {
    let n = 0;
    for (const c of list) {
      if (picked.length >= opts.size || n >= quota) break;
      if (pickedIds.has(c.theme.id)) continue;
      if ((kept.get(c.franchise) ?? 0) >= capOf(c.franchise)) continue;
      const song = songKey(c.franchise, c.theme.songTitle);
      if (songs.has(song)) continue;
      songs.add(song);
      picked.push(c);
      pickedIds.add(c.theme.id);
      kept.set(c.franchise, (kept.get(c.franchise) ?? 0) + 1);
      n++;
    }
  };

  for (const [name, min] of Object.entries(opts.minSeenBy ?? {})) {
    const knows = (c: Candidate) => c.seenBy.includes(name);
    take(eligible.filter(knows), min - picked.filter(knows).length);
  }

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
    if (total > capOf(f) && k < total) capped.set(f, { kept: k + pub(f), total: total + pub(f) });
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
 * Le plus présent dans les playlists AnimeThemes vient au moins en deuxième : des vues mal mesurées ne font pas
 * tomber l'opening phare sous le plafond (Guren no Yumiya).
 */
export function orderFranchiseByViews(pool: Candidate[]): void {
  const groups = new Map<string, Candidate[]>();
  for (const c of pool) groups.set(c.franchise, [...(groups.get(c.franchise) ?? []), c]);
  for (const list of groups.values()) {
    const scores = list.map((c) => c.score).sort((a, b) => b - a);
    const byViews = [...list].sort(
      (a, b) => (b.raw.youtubeViews ?? -1) - (a.raw.youtubeViews ?? -1) || b.score - a.score,
    );
    const flagship = byViews.reduce((a, b) => ((b.theme.playlists ?? 0) > (a.theme.playlists ?? 0) ? b : a));
    const at = byViews.indexOf(flagship);
    if (at > 1) byViews.splice(1, 0, ...byViews.splice(at, 1));
    byViews.forEach((c, i) => {
      c.score = scores[i] as number;
    });
  }
}
