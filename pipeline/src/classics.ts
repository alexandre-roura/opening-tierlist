import type { Theme } from "./model.ts";

/**
 * Qui a vu chaque franchise, d'après le catalogue seul : les `seenBy` (saison vue) de ses openings, plus les
 * `franchiseSeenBy` déjà écrits (une saison vue hors du catalogue ne se retrouve que là). `order` : ordre des joueurs.
 */
export function catalogFranchiseSeen(themes: readonly Theme[], order: readonly string[] = []) {
  const byFranchise = new Map<string, Set<string>>();
  for (const t of themes) {
    const set = byFranchise.get(t.anime.franchise) ?? new Set<string>();
    for (const p of [...(t.seenBy ?? []), ...(t.franchiseSeenBy ?? [])]) set.add(p);
    byFranchise.set(t.anime.franchise, set);
  }
  const rank = (p: string) => (order.includes(p) ? order.indexOf(p) : order.length);
  return (t: Theme): string[] =>
    [...(byFranchise.get(t.anime.franchise) ?? [])].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

const matches = (t: Theme, entry: string) => t.id === entry || t.anime.franchise === entry;

/**
 * Écrit `franchiseSeenBy` (joueurs qui ont vu une saison de la franchise) et `classic` (id ou franchise de la liste
 * `classics` de curation.yaml) ; un champ vide est retiré. Rien d'autre ne change.
 */
export function annotateThemes(
  themes: readonly Theme[],
  o: { franchiseSeenBy: (t: Theme) => string[]; classics: readonly string[] },
): Theme[] {
  return themes.map((t) => {
    const { franchiseSeenBy: _seen, classic: _classic, ...rest } = t;
    const seen = o.franchiseSeenBy(t);
    const classic = o.classics.some((c) => matches(t, c));
    return {
      ...rest,
      ...(seen.length ? { franchiseSeenBy: seen } : {}),
      ...(classic ? { classic: true as const } : {}),
    };
  });
}

/** Entrées de `classics` qui ne désignent aucun opening ni aucune franchise du catalogue (faute de frappe). */
export function unknownClassics(themes: readonly Theme[], classics: readonly string[]): string[] {
  return classics.filter((c) => !themes.some((t) => matches(t, c)));
}
